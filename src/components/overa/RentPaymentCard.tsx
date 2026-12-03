"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast, Toaster } from "sonner";
import { faToman, toPersianDigits } from "@/lib/format";

/**
 * «پرداخت اجاره» card — shown ONLY to the renter while the rental is active
 * (RENTAL_ACTIVE) and the rent has not been settled yet (rentPaidAt = null).
 * It appears right AFTER the renter pressed «کالا را سالم تحویل گرفتم».
 *
 * Pressing it opens the TEST payment gateway (درگاه پرداخت آزمایشی — sandbox):
 * the rent (days × dailyPrice) is charged from the renter's wallet, Overa's
 * 8% commission goes to the platform treasury (/admin-wallet) and the
 * remaining 92% is deposited into the HOST's wallet. The reservation stays
 * RENTAL_ACTIVE; the action is one-time (rentPaidAt guard server-side).
 */
export type RentPaymentCardProps = {
  reservationId: string;
  code: string;
  listingTitle: string;
  days: number;
  /** Rent amount (Toman) — days × dailyPrice snapshot on the reservation. */
  subtotal: number;
  /** Signed-in renter's wallet balance (Toman) — drives the top-up hint. */
  viewerWalletBalance: number;
  /** Optional callback after a successful payment (e.g. reload a list). */
  onSettled?: () => void;
};

export default function RentPaymentCard({
  reservationId,
  code,
  listingTitle,
  days,
  subtotal,
  viewerWalletBalance,
  onSettled,
}: RentPaymentCardProps) {
  const router = useRouter();
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState(false);

  const fee = Math.round((subtotal * 8) / 100);
  const hostShare = subtotal - fee;
  const insufficient = viewerWalletBalance < subtotal;

  async function confirmPayment() {
    setPaying(true);
    try {
      const res = await fetch(`/api/reservations/${reservationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pay_rent" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.extra?.needTopup) {
          toast.error(
            "موجودی کیف پول شما برای پرداخت اجاره کافی نیست؛ لطفاً ابتدا کیف پول را شارژ کنید.",
            { duration: 6000 },
          );
          setGatewayOpen(false);
          router.push("/wallet");
          return;
        }
        toast.error(data.error ?? "پرداخت اجاره انجام نشد.");
        return;
      }
      setPaid(true);
      setGatewayOpen(false);
      toast.success(
        "پرداخت آزمایشی انجام شد؛ کارمزد اٌوِرا کسر و مابقی به کیف پول میزبان واریز گردید.",
        { duration: 6000 },
      );
      onSettled?.();
      router.refresh();
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setPaying(false);
    }
  }

  return (
    <article
      className="bg-white rounded-2xl border border-purple-100 shadow-sm overflow-hidden"
      data-purpose="rent-payment-card"
    >
      {/* Card header + status chip */}
      <div className="p-4 bg-gradient-to-r from-purple-50 via-indigo-50/40 to-white border-b border-purple-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-soft text-m3-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-xl">payments</span>
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-800">پرداخت اجاره</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              سفارش #{code} — {listingTitle}
            </p>
          </div>
        </div>
        {paid ? (
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
            اجاره پرداخت شد ✓
          </span>
        ) : (
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-accent-gold/15 text-accent-gold border border-accent-gold/30 whitespace-nowrap">
            در انتظار تسویه شما
          </span>
        )}
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        <p className="text-xs text-slate-500 leading-relaxed">
          چون کالا را سالم تحویل گرفتید، اکنون نوبت تسویهٔ هزینهٔ اجارهٔ
          {" "}
          {toPersianDigits(days)} روزه است. پرداخت با «درگاه آزمایشی» انجام
          می‌شود (شبیه‌سازی)؛ {toPersianDigits(8)}٪ کارمزد اٌوِرا از همان مبلغ
          کسر و مابقی مستقیماً به کیف پول میزبان واریز می‌گردد.
        </p>

        {/* Amount breakdown */}
        <div className="rounded-2xl border border-purple-100 bg-[#faf9ff] divide-y divide-purple-100/70 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 text-xs">
            <span className="text-slate-600 font-semibold">
              هزینهٔ اجاره ({toPersianDigits(days)} روز × نرخ روزانه)
            </span>
            <span className="font-black text-slate-800">
              {faToman(subtotal)} تومان
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5 text-xs">
            <span className="text-slate-600 font-semibold">
              کارمزد اٌوِرا (۸٪)
            </span>
            <span className="font-black text-m3-primary">
              {faToman(fee)} تومان
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5 text-xs">
            <span className="text-slate-600 font-semibold">
              واریز به کیف پول میزبان
            </span>
            <span className="font-black text-emerald-700">
              {faToman(hostShare)} تومان
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3 bg-primary-soft/60 text-xs">
            <span className="text-on-surface font-extrabold">
              قابل پرداخت از کیف پول شما
            </span>
            <span className="font-black text-m3-primary text-sm">
              {faToman(subtotal)} تومان
            </span>
          </div>
        </div>

        {/* Wallet balance hint */}
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
            insufficient
              ? "bg-rose-50 text-rose-700 border border-rose-200"
              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
          }`}
        >
          <span className="material-symbols-outlined text-base">
            account_balance_wallet
          </span>
          موجودی کیف پول شما: {faToman(viewerWalletBalance)} تومان
          {insufficient && (
            <Link
              href="/wallet"
              className="mr-auto inline-flex items-center gap-1 underline font-bold"
            >
              شارژ کیف پول
              <span className="material-symbols-outlined text-sm">
                arrow_left
              </span>
            </Link>
          )}
        </div>

        {paid ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-700 flex items-center gap-2">
            <span className="material-symbols-outlined">verified</span>
            تسویهٔ اجاره ثبت شد؛ سهم میزبان به کیف پولش واریز و کارمزد اٌوِرا به
            حساب پلتفرم منتقل شد.
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setGatewayOpen(true)}
            className="group w-full py-3 px-3 rounded-2xl text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-1 bg-gradient-to-b from-m3-primary to-primary-container text-white shadow-lg shadow-m3-primary/25 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-m3-primary/30 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-m3-primary/50 focus-visible:ring-offset-2"
          >
            <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center transition-transform group-hover:scale-110">
              <span className="material-symbols-outlined text-lg">
                lock_open
              </span>
            </span>
            پرداخت اجاره ({faToman(subtotal)} تومان)
            <span className="text-[10px] font-medium text-white/75">
              درگاه پرداخت آزمایشی — شبیه‌سازی
            </span>
          </button>
        )}
      </div>

      {/* Test gateway modal */}
      {gatewayOpen && (
        <div
          className="fixed inset-0 z-[90] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!paying) setGatewayOpen(false);
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Gateway header */}
            <div className="bg-gradient-to-l from-m3-primary to-primary-container text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-xl">
                  verified_user
                </span>
                <div>
                  <p className="text-sm font-black">درگاه پرداخت آزمایشی اٌوِرا</p>
                  <p className="text-[10px] text-white/75">
                    محیط شبیه‌سازی — هیچ پول واقعی جابه‌جا نمی‌شود
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !paying && setGatewayOpen(false)}
                className="size-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
                aria-label="بستن درگاه"
              >
                <span className="material-symbols-outlined text-base">
                  close
                </span>
              </button>
            </div>

            {/* Gateway body */}
            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-semibold">
                    پرداخت هزینهٔ اجاره — سفارش #{code}
                  </span>
                  <span className="font-black text-slate-800 text-sm">
                    {faToman(subtotal)} تومان
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>کارمزد اٌوِرا (۸٪): {faToman(fee)} تومان</span>
                  <span>
                    سهم میزبان: {faToman(hostShare)} تومان
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>مبدأ: کیف پول مستأجر ({faToman(viewerWalletBalance)} تومان)</span>
                  <span className="font-mono">SANDBOX-GATEWAY</span>
                </div>
              </div>

              {insufficient && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700 flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">
                    error
                  </span>
                  موجودی کیف پول کافی نیست؛ ابتدا آن را شارژ کنید.
                  <Link href="/wallet" className="mr-auto underline">
                    شارژ
                  </Link>
                </div>
              )}

              <button
                type="button"
                onClick={confirmPayment}
                disabled={paying || insufficient}
                className="w-full py-3 rounded-xl bg-m3-primary hover:bg-primary-container disabled:bg-m3-primary/50 text-white text-sm font-black shadow-md shadow-m3-primary/25 transition-all active:scale-[0.99] disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {paying ? (
                  <>
                    <span className="inline-block animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></span>
                    در حال انجام پرداخت آزمایشی…
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-lg">
                      task_alt
                    </span>
                    تأیید و پرداخت آزمایشی
                  </>
                )}
              </button>
              <p className="text-[10px] text-slate-400 text-center leading-relaxed">
                با تأیید، مبلغ از کیف پول شما کسر، ۸٪ کارمزد اٌوِرا به حساب
                پلتفرم واریز و مابقی به کیف پول میزبان منتقل می‌شود. امکان
                انجام دوباره وجود ندارد.
              </p>
            </div>
          </div>
        </div>
      )}

      <Toaster position="top-center" richColors />
    </article>
  );
}
