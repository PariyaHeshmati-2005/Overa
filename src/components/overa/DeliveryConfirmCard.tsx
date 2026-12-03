"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import OtpConfirmFlow from "./OtpConfirmFlow";

/**
 * «تأیید دریافت کالا» card — shown ONLY to the renter while the host has
 * recorded the hand-over (status DELIVERED). The deposit (ودیعه) has already
 * been paid BEFORE this card (pay stage). TWO options:
 *
 *  1. «کالا را سالم تحویل گرفتم» → OTP (DELIVERY_RECEIVED) → RENTAL_ACTIVE;
 *     the rental process starts and the daily-rate rent is charged now.
 *     deliveryStatus = ACCEPTED_CLEAN.
 *  2. «عدم تحویل و اعلام خسارت» → refuse_delivery: the whole rental
 *     process stops, the escrowed deposit flows back to the renter's WALLET
 *     and a failed-rental comment (cumulative counter) is recorded on the
 *     host's reviews.
 */
export type DeliveryConfirmCardProps = {
  reservationId: string;
  code: string;
  listingTitle: string;
  hostName: string;
  /** Optional callback after a verified code (e.g. reload a list). */
  onSettled?: () => void;
};

type Mode = null | "clean" | "refuse";

export default function DeliveryConfirmCard({
  reservationId,
  code,
  listingTitle,
  hostName,
  onSettled,
}: DeliveryConfirmCardProps) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [refuseNote, setRefuseNote] = useState("");
  const [refusing, setRefusing] = useState(false);

  async function refuseDelivery() {
    if (
      !window.confirm(
        `آیا برای سفارش «${code}» «اعلام خسارت و عدم تحویل کالا» ثبت شود؟ فرآیند اجاره به‌طور کامل متوقف می‌شود، کالا نزد میزبان می‌ماند و ودیعه به کیف پول شما واریز می‌شود (شبیه‌سازی).`,
      )
    )
      return;
    setRefusing(true);
    try {
      const res = await fetch(`/api/reservations/${reservationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "refuse_delivery",
          ...(refuseNote.trim() ? { note: refuseNote.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "ثبت عدم تحویل ممکن نشد.");
        return;
      }
      toast.success(
        "فرآیند اجاره متوقف شد و ودیعه به کیف پول شما واریز شد؛ می‌توانید تجربهٔ خود را از این اجارهٔ ناموفق در «ثبت دیدگاه» ثبت کنید.",
        { duration: 6000 },
      );
      onSettled?.();
      router.refresh();
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setRefusing(false);
    }
  }

  return (
    <article
      className="bg-white rounded-2xl border border-purple-100 shadow-sm overflow-hidden"
      data-purpose="delivery-confirmation-card"
    >
      {/* Card header + status chip */}
      <div className="p-4 bg-gradient-to-r from-purple-50 via-indigo-50/40 to-white border-b border-purple-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-soft text-m3-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-xl">package_2</span>
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-800">
              تأیید دریافت کالا
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              سفارش #{code} — {listingTitle}
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-accent-gold/15 text-accent-gold border border-accent-gold/30 whitespace-nowrap">
          در انتظار بازرسی شما
        </span>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        <div className="space-y-1.5">
          <p className="text-sm font-bold text-slate-800">
            وضعیت کالا را هنگام تحویل بررسی و اعلام کنید
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            میزبان ({hostName}) تحویل این کالا را در سیستم ثبت کرده است. کالا
            را بازرسی کنید و یکی از گزینه‌های زیر را انتخاب نمایید؛ انتخاب شما
            در رویدادهای اجاره ثبت می‌شود.
          </p>
        </div>

        {mode === null && (
          <div className="space-y-3">
            {/* Option 1: clean hand-over (OTP-gated) — full width, single
                column, exactly like the damage option below. */}
            <button
              type="button"
              onClick={() => setMode("clean")}
              className="group w-full min-h-[88px] py-3 px-3 rounded-2xl text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-m3-primary to-primary-container text-white shadow-lg shadow-m3-primary/25 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-m3-primary/30 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-m3-primary/50 focus-visible:ring-offset-2"
            >
              <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center transition-transform group-hover:scale-110">
                <span className="material-symbols-outlined text-lg">
                  check_circle
                </span>
              </span>
              کالا را سالم تحویل گرفتم
              <span className="text-[10px] font-medium text-white/75">
                تأیید نهایی با کد پیامکی
              </span>
            </button>

            {/* Option 2: «اعلام خسارت و عدم تحویل کالا» — the whole rental
                process stops and the deposit returns to the renter's wallet. */}
            <div className="rounded-2xl border border-rose-200/70 bg-rose-50/40 p-3 space-y-2">
              <p className="text-[11px] font-bold text-rose-700 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm">gavel</span>
                در صورت مشاهدهٔ خسارت و عدم تحویل
              </p>
              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode("refuse")}
                  className="group min-h-[72px] py-2.5 px-3 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-1 bg-white text-rose-700 border border-rose-200 transition-all duration-200 hover:bg-rose-50 hover:border-rose-300 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/50 focus-visible:ring-offset-2"
                >
                  <span className="w-7 h-7 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center transition-transform group-hover:scale-110">
                    <span className="material-symbols-outlined text-base">
                      block
                    </span>
                  </span>
                  عدم تحویل و اعلام خسارت
                  <span className="text-[10px] font-medium text-rose-400">
                    توقف کامل اجاره و واریز ودیعه به کیف پول
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {mode === "clean" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 bg-surface-container rounded-xl px-3 py-2">
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-m3-primary text-base">
                  package_2
                </span>
                تأیید دریافت سالم با کد یک‌بارمصرف
              </span>
              <button
                type="button"
                onClick={() => setMode(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
                title="بازگشت به گزینه‌ها"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
            <OtpConfirmFlow
              reservationId={reservationId}
              stage="DELIVERY_RECEIVED"
              requestLabel="سالم تحویل گرفتم"
              successMessage="تحویل کالا با موفقیت تأیید و اجاره فعال شد؛ اکنون دکمهٔ «پرداخت اجاره» برای تسویهٔ هزینهٔ اجاره فعال است."
              onVerified={onSettled}
            />
          </div>
        )}

        {mode === "refuse" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 bg-surface-container rounded-xl px-3 py-2">
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-rose-600 text-base">
                  block
                </span>
                اعلام خسارت و عدم تحویل کالا — توقف اجاره
              </span>
              <button
                type="button"
                onClick={() => setMode(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
                title="بازگشت به گزینه‌ها"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
            <ul className="text-[11px] text-slate-600 leading-6 list-disc pr-4 space-y-1">
              <li>فرآیند اجاره به‌طور کامل متوقف می‌شود و امکان بازگشت آن وجود ندارد.</li>
              <li>
                ودیعهٔ بلوکه‌شده به کیف پول شما واریز می‌شود و (در صورت پرداخت)
                وجه اجاره نیز بازگردانده می‌شود (شبیه‌سازی).
              </li>
              <li>میزبان و کارشناسان اٌوِرا بلافاصله مطلع می‌شوند.</li>
              <li>
                این اجاره «ناموفق» ثبت می‌شود و می‌توانید تجربهٔ خود را با تعداد
                ستاره و توضیح در بخش ثبت دیدگاه بنویسید.
              </li>
            </ul>
            <textarea
              value={refuseNote}
              onChange={(e) => setRefuseNote(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="شرح خسارت مشاهده‌شده (اختیاری اما توصیه می‌شود) — مثلاً: صفحهٔ دستگاه ترک خورده است و روشن نمی‌شود…"
              className="w-full text-xs rounded-xl border border-outline-variant/60 bg-surface-container-low px-3 py-2.5 text-on-surface focus:outline-none focus:ring-2 focus:ring-m3-primary/30 resize-none"
            />
            <button
              type="button"
              onClick={() => void refuseDelivery()}
              disabled={refusing}
              className="w-full py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition active:scale-[0.99] bg-m3-error hover:bg-m3-error/90 text-on-primary shadow-md disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-base">gavel</span>
              {refusing
                ? "در حال ثبت عدم تحویل…"
                : "ثبت عدم تحویل و اعلام خسارت"}
            </button>
          </div>
        )}

        <p className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-50 pt-3">
          انتخاب شما در «رویدادهای این اجاره» ثبت می‌شود؛ در صورت نیاز به گفتگو
          از دکمهٔ «گفتگو» استفاده کنید. این فرآیند جایگزین مراجع قانونی نیست.
        </p>
      </div>
    </article>
  );
}
