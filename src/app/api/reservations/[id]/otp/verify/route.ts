import { db } from "@/lib/db";
import { jsonError, jsonOk, requireUser } from "@/lib/api";
import { notifyAdmins, type NotifyDb } from "@/lib/admin-notify";
import { assertOtpStageAllowed, consumeReservationOtp, isReservationOtpStage, normalizeOtpCode, OtpError } from "@/lib/reservation-otp";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/reservations/[id]/otp/verify — verify a one-time code and apply
 * the guarded reservation state change in ONE transaction:
 *   - DELIVERY_RECEIVED (renter, DELIVERED): → RENTAL_ACTIVE + actualStartAt.
 *     No money moves here — the rent is settled afterwards by the renter's
 *     explicit «پرداخت اجاره» (pay_rent) action with Overa's 8% commission.
 *   - RETURN_RECEIVED   (host, RETURN_REQUESTED): → COMPLETED + the deposit is
 *     released automatically to the renter's wallet + the renter is invited to
 *     submit their own review (stars + comment) for this successful rental.
 * The status guard (`updateMany` on the expected status) is re-evaluated
 * inside the transaction, so concurrent clicks / stale tabs can never apply
 * the same transition twice, and a code consumed by a failed transition is
 * rolled back untouched.
 */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const user = auth.user;

  const body = await req.json().catch(() => ({}));
  const stage = body.stage;
  if (!isReservationOtpStage(stage)) {
    return jsonError("مرحله تأیید (stage) نامعتبر است.", 422);
  }
  const code = normalizeOtpCode(body.code);
  if (code.length !== 6) {
    return jsonError("کد تایید ۶ رقمی را وارد کنید.", 422);
  }

  const reservation = await db.reservation.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      listingId: true,
      renterId: true,
      hostId: true,
      status: true,
      subtotal: true,
      days: true,
      deposit: true,
      depositStatus: true,
    },
  });
  if (!reservation) return jsonError("رزرو یافت نشد.", 404);

  try {
    // Ownership + role + current-status gate; the same guard is enforced
    // atomically inside the transaction below.
    assertOtpStageAllowed(reservation, user, stage);
  } catch (e) {
    if (e instanceof OtpError) return jsonError(e.message, e.status);
    throw e;
  }

  try {
    const result = await consumeReservationOtp({
      reservationId: reservation.id,
      user: { id: user.id },
      stage,
      code,
      applyStateChange: async (tx) => {
        const now = new Date();

        if (stage === "AGREEMENT_SIGNATURE") {
          // Digital contract signature — renter only (gated above). Two cases:
          //  REQUESTED → the renter signs first; the host is then notified to
          //              approve (status stays REQUESTED until they act).
          //  APPROVED  → the signature doubles as «تایید قرارداد»: the order
          //              moves to AGREEMENT and payment unlocks.
          const wasApproved = reservation.status === "APPROVED";
          const claimed = await tx.reservation.updateMany({
            where: {
              id: reservation.id,
              status: reservation.status,
              renterId: user.id,
              signedByRenterAt: null,
            },
            data: {
              signedByRenterAt: now,
              ...(wasApproved ? { status: "AGREEMENT" } : {}),
            },
          });
          if (claimed.count !== 1) {
            throw new OtpError(
              "امضای قرارداد قبلاً ثبت شده یا وضعیت سفارش تغییر کرده است؛ صفحه را به‌روزرسانی کنید.",
              409,
            );
          }
          await tx.reservationEvent.create({
            data: {
              reservationId: reservation.id,
              actor: "renter",
              type: "SIGN_AGREEMENT",
              message: wasApproved
                ? "قرارداد با امضای دیجیتال مستأجر تایید شد؛ آماده انجام پرداخت."
                : "مستأجر قرارداد را با امضای دیجیتال ثبت کرد؛ منتظر تایید مالک.",
            },
          });
          await tx.notification.create({
            data: {
              userId: reservation.hostId,
              type: "RESERVATION",
              title: wasApproved ? "قرارداد امضا و تایید شد" : "قرارداد از سوی مستأجر امضا شد",
              body: wasApproved
                ? `امضای دیجیتال «${reservation.code}» ثبت شد؛ منتظر انجام پرداخت آزمایشی هستید.`
                : `مستأجر قرارداد «${reservation.code}» را با کد یک‌بارمصرف امضا کرد؛ لطفاً شما نیز درخواست را تایید کنید.`,
              link: "/host-dashboard",
            },
          });
          return { status: wasApproved ? "AGREEMENT" : "REQUESTED" };
        }

        if (stage === "DELIVERY_RECEIVED") {
          // Renter confirms receipt («سلامت تحویل گرفتم») → the rental process
          // STARTS here: the real start time is recorded and the order becomes
          // RENTAL_ACTIVE. NO money moves at this point — the daily-rate rent
          // (days × dailyPrice) is settled by the renter's explicit
          // «پرداخت اجاره» action (pay_rent): Overa keeps an 8% commission and
          // the remaining 92% is deposited into the host's wallet. The deposit
          // was already escrowed BEFORE this confirmation (pay stage).
          const claimed = await tx.reservation.updateMany({
            where: { id: reservation.id, status: "DELIVERED", renterId: user.id },
            data: {
              status: "RENTAL_ACTIVE",
              actualStartAt: now,
              deliveryStatus: "ACCEPTED_CLEAN",
            },
          });
          if (claimed.count !== 1) {
            throw new OtpError(
              "وضعیت سفارش تغییر کرده است؛ صفحه را به‌روزرسانی و دوباره تلاش کنید.",
              409,
            );
          }
          await tx.reservationEvent.create({
            data: {
              reservationId: reservation.id,
              actor: "renter",
              type: "CONFIRM_DELIVERY",
              message: `دریافت کالا با کد یک‌بارمصرف توسط مستأجر تأیید شد؛ روند اجاره آغاز شد. هزینهٔ اجارهٔ روزانه (${reservation.days} روز — ${reservation.subtotal.toLocaleString("fa-IR")} تومان) با دکمهٔ «پرداخت اجاره» تسویه می‌شود (کارمزد اٌوِرا ۸٪ از آن کسر و مابقی به کیف پول میزبان واریز می‌گردد).`,
            },
          });
          await tx.notification.create({
            data: {
              userId: reservation.hostId,
              type: "RESERVATION",
              title: "دریافت کالا تأیید شد",
              body: `مستأجر دریافت «${reservation.code}» را تأیید کرد؛ روند اجاره فعال شد. پس از «پرداخت اجاره» توسط مستأجر، سهم شما (۹۲٪ هزینهٔ اجاره) به کیف پولتان واریز می‌شود.`,
              link: "/host-dashboard",
            },
          });
          await tx.notification.create({
            data: {
              userId: reservation.renterId,
              type: "RESERVATION",
              title: "اجاره فعال شد — نوبت پرداخت اجاره",
              body: `دریافت «${reservation.code}» تأیید و اجاره فعال شد. اکنون دکمهٔ «پرداخت اجاره» (${reservation.subtotal.toLocaleString("fa-IR")} تومان + کارمزد اٌوِرا ۸٪) در صفحهٔ روند اجاره فعال است؛ پرداخت آزمایشی را انجام دهید.`,
              link: `/rental-lifecycle/${reservation.id}`,
            },
          });
          return { status: "RENTAL_ACTIVE" };
        }

        // RETURN_RECEIVED — host confirms a healthy return («تحویل سالم
        // گرفتم»). The rental process ENDS here: the order completes, the
        // escrowed deposit is released AUTOMATICALLY to the renter's wallet
        // and a successful-rental comment (cumulative counter) is recorded on
        // the host's reviews. Optional free-text protocol reuses hostProtocol.
        const protocol =
          String(body.note ?? "").trim() ||
          "کالا سالم بازگشت داده شد؛ تأیید دریافت با کد یک‌بارمصرف انجام شد.";
        const depositWasHeld = reservation.depositStatus === "HELD";
        const claimed = await tx.reservation.updateMany({
          where: { id: reservation.id, status: "RETURN_REQUESTED", hostId: user.id },
          data: {
            status: "COMPLETED",
            returnConfirmedAt: now,
            ...(depositWasHeld ? { depositStatus: "REFUNDED" } : {}),
            hostProtocol: protocol,
          },
        });
        if (claimed.count !== 1) {
          throw new OtpError(
            "وضعیت سفارش تغییر کرده است؛ صفحه را به‌روزرسانی و دوباره تلاش کنید.",
            409,
          );
        }
        // Automatic deposit release (sandbox): the deposit flows straight back
        // into the renter's wallet — no operator step in between.
        if (depositWasHeld) {
          await tx.walletTransaction.create({
            data: {
              userId: reservation.renterId,
              type: "DEPOSIT_RELEASE",
              amount: reservation.deposit,
              status: "COMPLETED",
              reference: reservation.code,
              description:
                "آزادسازی خودکار ودیعه و واریز به کیف پول مستأجر — بازگشت سالم کالا (حالت شبیه‌سازی)",
            },
          });
          await tx.user.update({
            where: { id: reservation.renterId },
            data: { walletBalance: { increment: reservation.deposit } },
          });
        }
        await tx.reservationEvent.create({
          data: {
            reservationId: reservation.id,
            actor: "host",
            type: "CONFIRM_RETURN",
            message: depositWasHeld
              ? `بازگشت کالا با کد یک‌بارمصرف توسط میزبان تأیید شد؛ اجاره تکمیل و ودیعه به‌صورت خودکار (${reservation.deposit.toLocaleString("fa-IR")} تومان) به کیف پول مستأجر واریز گردید (شبیه‌سازی).`
              : "بازگشت کالا با کد یک‌بارمصرف توسط میزبان تأیید شد؛ اجاره تکمیل شد.",
          },
        });
        // No automatic review is written anymore: after EVERY rental —
        // successful or unsuccessful — the renter themselves submits their
        // stars + comment from /submit-review (see the invitation below).
        await tx.notification.create({
          data: {
            userId: reservation.renterId,
            type: "REVIEW",
            title: "اجاره تکمیل شد — دیدگاه خود را ثبت کنید",
            body: depositWasHeld
              ? `میزبان بازگشت «${reservation.code}» را تأیید کرد؛ اجاره تکمیل و ودیعه به‌صورت خودکار به کیف پول شما واریز شد. لطفاً تجربهٔ خود را با تعداد ستاره و توضیح ثبت کنید.`
              : `میزبان بازگشت «${reservation.code}» را تأیید کرد؛ اجاره تکمیل شد. لطفاً تجربهٔ خود را با تعداد ستاره و توضیح ثبت کنید.`,
            link: `/submit-review?reservation=${reservation.id}`,
          },
        });
        // Oversight: the admin must know this rental closed successfully.
        await notifyAdmins(
          tx as unknown as NotifyDb,
          {
            type: "RESERVATION",
            title: "بازگشت سالم کالا تأیید شد",
            body: `سفارش «${reservation.code}» تکمیل شد: کالا با تأیید میزبان سالم به مالک بازگشته و ودیعه به‌صورت خودکار به کیف پول مستأجر واریز شده است.`,
            link: "/admin-dashboard",
          },
          [reservation.renterId, reservation.hostId],
        );
        return { status: "COMPLETED" };
      },
    });

    return jsonOk({ ok: true, stage, ...result });
  } catch (e) {
    if (e instanceof OtpError) return jsonError(e.message, e.status, e.extra);
    return jsonError("خطای غیرمنتظره در تأیید کد.", 500);
  }
}
