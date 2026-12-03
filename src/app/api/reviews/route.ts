import { db } from "@/lib/db";
import { jsonError, jsonOk, requireUser } from "@/lib/api";
import { isReviewableOutcome } from "@/lib/rental-state";

/**
 * POST /api/reviews — submit a review tied to a finished rental
 * (Body { reservationId, rating, comment }).
 *
 * Only the RENTER of a SUCCESSFUL (COMPLETED) or UNSUCCESSFUL (refused at
 * hand-over → CANCELLED + REFUSED_DAMAGE; damage cases closed by the admin
 * ruling also end COMPLETED) rental may review it — one review per rental.
 * Reviews are stars + the person's own description; nothing else. The
 * listing's rating aggregate is recomputed from real data.
 */
export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const user = auth.user;

  const body = await req.json().catch(() => ({}));
  const reservationId = body.reservationId ? String(body.reservationId) : "";
  const rating = Math.floor(Number(body.rating));
  const comment = String(body.comment ?? "").trim();

  if (!reservationId) return jsonError("رزرو مشخص نیست.");
  if (!(rating >= 1 && rating <= 5)) return jsonError("امتیاز بین ۱ تا ۵ لازم است.");
  if (comment.length < 5) return jsonError("متن دیدگاه کوتاه است.");
  if (comment.length > 2000)
    return jsonError("متن دیدگاه بیش از حد طولانی است (حداکثر ۲۰۰۰ کاراکتر).");

  // ---- Verified path: tied to a finished (successful or unsuccessful) rental
  const reservation = await db.reservation.findUnique({ where: { id: reservationId } });
  if (!reservation) return jsonError("رزرو یافت نشد.", 404);
  if (reservation.renterId !== user.id && reservation.hostId !== user.id)
    return jsonError("فقط طرفین اجاره می‌توانند دیدگاه ثبت کنند.", 403);
  if (reservation.renterId !== user.id)
    return jsonError("ثبت دیدگاه پس از پایان اجاره فقط بر عهدهٔ مستأجر است.", 403);
  if (!isReviewableOutcome(reservation.status, reservation.deliveryStatus))
    return jsonError(
      "ثبت دیدگاه پس از پایان اجاره (موفق یا ناموفق) امکان‌پذیر است.",
      422,
    );

  const existing = await db.review.findFirst({
    where: { reservationId, authorId: user.id },
  });
  if (existing) return jsonError("برای این اجاره قبلاً دیدگاه ثبت کرده‌اید.", 409);

  const review = await db.review.create({
    data: {
      listingId: reservation.listingId,
      authorId: user.id,
      reservationId,
      rating,
      comment,
    },
  });

  // Recompute listing aggregates from real data.
  const agg = await db.review.aggregate({
    where: { listingId: reservation.listingId },
    _avg: { rating: true },
    _count: { rating: true },
  });
  await db.listing.update({
    where: { id: reservation.listingId },
    data: {
      rating: Math.round((agg._avg.rating ?? 0) * 10) / 10,
      reviewsCount: agg._count.rating,
    },
  });

  await db.notification.create({
    data: { userId: reservation.hostId, type: "REVIEW", title: "دیدگاه جدید", body: `${user.name} برای اجاره «${reservation.code}» دیدگاه ثبت کرد.`, link: "/reviews" },
  });

  return jsonOk({ review }, 201);
}
