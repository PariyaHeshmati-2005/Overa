"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { faDateTime, faNumber, faToman, toPersianDigits } from "@/lib/format";
import { toast, Toaster } from "sonner";

/* ---------------------------------- types --------------------------------- */

type LedgerRow = {
  id: string;
  type: string;
  amount: number;
  status: string;
  reference: string | null;
  description: string;
  createdAt: string;
};

type MonthPoint = { key: string; label: string; revenue: number };

type WalletData = {
  balance: number;
  totalRevenue: number;
  totalPayouts: number;
  pendingPayouts: number;
  netIncome: number;
  feePercent: number;
  commissionCount: number;
  settledRentals: number;
  gmv: number;
  avgCommissionPerRental: number;
  thisMonth: number;
  lastMonth: number;
  bestMonth: MonthPoint;
  monthly: MonthPoint[];
  transactions: LedgerRow[];
  notice: string;
};

const TX_TYPE_META: Record<string, { label: string; icon: string; cls: string }> =
  {
    PLATFORM_FEE: {
      label: "کارمزد اٌوِرا",
      icon: "savings",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    PAYOUT: {
      label: "برداشت درآمد",
      icon: "account_balance",
      cls: "bg-amber-50 text-amber-800 border-amber-200",
    },
  };

const MIN_PAYOUT = 100_000;

/** Sticky live-sync interval — lower value = snappier "لحظه‌ای" display. */
const REFRESH_MS = 10_000;

export default function AdminWalletClient({
  viewer,
}: {
  viewer: { id: string; name: string };
}) {
  const [data, setData] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState<string>("");
  const [payoutBusy, setPayoutBusy] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/wallet", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error ?? "خطا در دریافت داده‌ها");
      setData(body);
      setLastSync(new Date());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "خطای نامشخص");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    timerRef.current = setInterval(load, REFRESH_MS);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [load]);

  async function submitPayout() {
    const amount = Number(payoutAmount.replace(/[^\d]/g, ""));
    if (!amount || amount < MIN_PAYOUT) {
      toast.error("حداقل مبلغ برداشت ۱۰۰,۰۰۰ تومان است.");
      return;
    }
    if (data && amount > data.balance) {
      toast.error("موجودی کافی نیست.");
      return;
    }
    setPayoutBusy(true);
    try {
      const res = await fetch("/api/admin/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "payout", amount }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? "ثبت برداشت ناموفق بود.");
      toast.success(body?.notice ?? "درخواست برداشت ثبت شد.");
      setPayoutOpen(false);
      setPayoutAmount("");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "خطای نامشخص");
    } finally {
      setPayoutBusy(false);
    }
  }

  const monthly = data?.monthly ?? [];
  const chartMax = Math.max(1, ...monthly.map((m) => m.revenue));
  const growth =
    data && data.lastMonth > 0
      ? Math.round(((data.thisMonth - data.lastMonth) / data.lastMonth) * 100)
      : data && data.thisMonth > 0
        ? 100
        : 0;

  return (
    <div className="bg-m3-background text-on-background antialiased min-h-screen flex flex-col">
      <Toaster position="top-center" richColors />

      {/* ==================== CONTEXT STRIP ==================== */}
      <div className="bg-surface-container-lowest/90 backdrop-blur-md border-b border-outline-variant/40 px-4 lg:px-8 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-sm font-extrabold tracking-tight text-on-surface truncate">
              اٌوِرا — کیف پول و میزان درآمد پلتفرم
            </h1>
            <span className="hidden sm:inline-block px-2 py-0.5 text-[11px] font-bold bg-primary-container text-white rounded-full">
              پنل مدیریت اٌوِرا
            </span>
            <span className="hidden md:flex items-center gap-2 bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-3 py-1 rounded-full text-xs font-semibold">
              <span className="size-2 rounded-full bg-emerald-500 animate-ping"></span>
              <span>
                همگام‌سازی زنده هر {toPersianDigits(REFRESH_MS / 1000)} ثانیه
                {lastSync
                  ? ` — آخرین: ${faDateTime(lastSync.toISOString())}`
                  : ""}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/admin-dashboard"
              className="flex items-center gap-1.5 px-3 py-2 bg-surface-container text-on-surface text-xs font-bold rounded-xl hover:bg-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-sm">
                dashboard
              </span>
              <span className="hidden sm:inline">بازگشت به داشبورد کلان</span>
            </Link>
            <button
              className="flex items-center gap-1.5 px-3 py-2 bg-primary-container text-white text-xs font-bold rounded-xl hover:bg-m3-primary shadow-sm hover:shadow-m3-primary/25 transition-all"
              onClick={load}
            >
              <span className="material-symbols-outlined text-sm">
                autorenew
              </span>
              <span className="hidden sm:inline">به‌روزرسانی آنی</span>
            </button>
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-7xl mx-auto w-full p-4 lg:p-8 space-y-8">
        {/* ==================== HERO WALLET CARD ==================== */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-m3-primary via-primary-container to-primary-container text-white shadow-xl shadow-m3-primary/20 p-6 lg:p-8">
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                "radial-gradient(circle at 85% 20%, rgba(255,255,255,.55) 0, transparent 42%)",
            }}
          ></div>
          <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-white/80">
                <span className="material-symbols-outlined text-base">
                  account_balance_wallet
                </span>
                موجودی درآمد اٌوِرا (قابل برداشت) — به‌روزرسانی لحظه‌ای
              </div>
              <p className="text-4xl lg:text-5xl font-black tracking-tight">
                {loading ? (
                  <span className="inline-block w-56 h-10 rounded-xl bg-white/20 animate-pulse"></span>
                ) : (
                  faToman(data?.balance ?? 0)
                )}
                <span className="text-sm font-semibold text-white/80 mr-2">
                  تومان
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="bg-white/15 rounded-full px-3 py-1">
                  کارمزد {toPersianDigits(data?.feePercent ?? 8)}٪ از هر اجارهٔ
                  تسویه‌شده
                </span>
                {data && data.pendingPayouts > 0 && (
                  <span className="bg-amber-400/25 text-amber-100 rounded-full px-3 py-1">
                    برداشت در جریان: {faToman(data.pendingPayouts)} تومان
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setPayoutOpen(true)}
                disabled={!data || data.balance < MIN_PAYOUT}
                className="px-5 py-3 rounded-xl bg-white text-m3-primary text-sm font-black shadow-md hover:bg-white/90 transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-lg">
                  payments
                </span>
                برداشت از درآمد اٌوِرا
              </button>
            </div>
          </div>

          {/* Sub KPIs */}
          <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
            {[
              {
                label: "درآمد ناخالص کل (کارمزدها)",
                value: faToman(data?.totalRevenue ?? 0),
                icon: "savings",
              },
              {
                label: "درآمد خالص (منهای برداشت‌ها)",
                value: faToman(data?.netIncome ?? 0),
                icon: "trending_up",
              },
              {
                label: "برداشت‌های انجام‌شده",
                value: faToman(data?.totalPayouts ?? 0),
                icon: "account_balance",
              },
              {
                label: "گردش اجاره (سهم میزبانان)",
                value: faToman(data?.gmv ?? 0),
                icon: "currency_exchange",
              },
            ].map((k) => (
              <div
                key={k.label}
                className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl px-4 py-3"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-white/75">
                  <span className="material-symbols-outlined text-sm">
                    {k.icon}
                  </span>
                  {k.label}
                </div>
                <p className="text-lg font-black mt-1">
                  {loading ? "…" : k.value}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ==================== MONTHLY CHART + STATS ==================== */}
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Chart card */}
          <div className="xl:col-span-2 bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-sm p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-m3-primary">
                    bar_chart
                  </span>
                  روند درآمد اٌوِرا در ماه‌های مختلف
                </h3>
                <p className="text-xs text-on-surface-variant mt-1">
                  کارمزد تسویه‌شده در هر ماه (۱۲ ماه اخیر — تقویم جلالی)
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full px-3 py-1 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm">
                    calendar_month
                  </span>
                  این ماه: {faToman(data?.thisMonth ?? 0)} تومان
                </span>
                <span
                  className={`rounded-full px-3 py-1 border flex items-center gap-1 ${
                    growth >= 0
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                  }`}
                >
                  <span className="material-symbols-outlined text-sm">
                    {growth >= 0 ? "trending_up" : "trending_down"}
                  </span>
                  {growth >= 0 ? "+" : "−"}
                  {faNumber(Math.abs(growth))}٪ نسبت به ماه قبل
                </span>
              </div>
            </div>

            {/* Bars */}
            <div className="flex items-end justify-between gap-1.5 sm:gap-2 h-56 pt-4 border-t border-outline-variant/30">
              {monthly.length === 0 || loading ? (
                <div className="w-full h-full rounded-xl bg-surface-container animate-pulse"></div>
              ) : (
                monthly.map((m, i) => {
                  const h = Math.round((m.revenue / chartMax) * 100);
                  const isCurrent = i === monthly.length - 1;
                  return (
                    <div
                      key={m.key}
                      className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-0 group"
                      title={`${m.label}: ${faToman(m.revenue)} تومان`}
                    >
                      <span className="text-[9px] sm:text-[10px] font-bold text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                        {faToman(m.revenue)}
                      </span>
                      <div
                        className={`w-full max-w-9 rounded-t-lg transition-all duration-500 ${
                          isCurrent
                            ? "bg-gradient-to-t from-m3-primary to-primary-container"
                            : m.revenue > 0
                              ? "bg-gradient-to-t from-secondary-fixed-dim to-secondary-container"
                              : "bg-surface-container-highest"
                        }`}
                        style={{ height: `${Math.max(3, h)}%` }}
                      ></div>
                      <span
                        className={`text-[9px] sm:text-[10px] font-semibold whitespace-nowrap ${
                          isCurrent ? "text-m3-primary font-black" : "text-on-surface-variant"
                        }`}
                      >
                        {m.label.split(" ")[0]}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
            <p className="text-[11px] text-on-surface-variant mt-3 text-center">
              ماه‌ها از راست به چپ قدیمی به جدید (ماه جاری با رنگ اصلی اٌوِرا
              مشخص است) — مقدار دقیق با نگه‌داشتن نشانگر روی ستون‌ها نمایش داده
              می‌شود.
            </p>
          </div>

          {/* Side stats */}
          <div className="space-y-4">
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-sm p-5 space-y-4">
              <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-m3-primary">
                  query_stats
                </span>
                سود و زیان در یک نگاه
              </h3>
              {[
                {
                  label: "بهترین ماه (بیشترین کارمزد)",
                  value: data?.bestMonth.revenue
                    ? `${data.bestMonth.label} — ${faToman(data.bestMonth.revenue)} تومان`
                    : "—",
                  icon: "workspace_premium",
                  cls: "text-amber-700 bg-amber-50 border-amber-200",
                },
                {
                  label: "میانگین کارمزد هر اجاره",
                  value: `${faToman(data?.avgCommissionPerRental ?? 0)} تومان`,
                  icon: "percent",
                  cls: "text-m3-primary bg-primary-soft border-m3-primary/20",
                },
                {
                  label: "اجاره‌های تسویه‌شده (پرداخت اجاره)",
                  value: `${faNumber(data?.settledRentals ?? 0)} سفارش`,
                  icon: "fact_check",
                  cls: "text-emerald-700 bg-emerald-50 border-emerald-200",
                },
                {
                  label: "تعداد تراکنش‌های کارمزد",
                  value: `${faNumber(data?.commissionCount ?? 0)} مورد`,
                  icon: "receipt_long",
                  cls: "text-m3-secondary bg-secondary-fixed border-secondary-fixed-dim",
                },
              ].map((s) => (
                <div
                  key={s.label}
                  className="flex items-start justify-between gap-3 text-xs"
                >
                  <span className="flex items-center gap-1.5 text-on-surface-variant font-semibold">
                    <span className="material-symbols-outlined text-base">
                      {s.icon}
                    </span>
                    {s.label}
                  </span>
                  <span
                    className={`font-black px-2 py-1 rounded-lg border text-left ${s.cls}`}
                  >
                    {loading ? "…" : s.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-m3-primary/20 bg-primary-soft/50 p-4 text-[11px] text-on-surface-variant leading-relaxed">
              <span className="font-black text-m3-primary flex items-center gap-1.5 mb-1">
                <span className="material-symbols-outlined text-base">
                  science
                </span>
                حالت شبیه‌سازی
              </span>
              {data?.notice ??
                "درآمد اٌوِرا = کارمزد ۸٪ اجاره‌ها (دفتر درون‌برنامه‌ای)."}
            </div>
          </div>
        </section>

        {/* ==================== LEDGER ==================== */}
        <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-outline-variant/40 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-extrabold text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-m3-primary">
                receipt_long
              </span>
              گردش حساب کیف پول اٌوِرا
            </h3>
            <span className="text-xs text-on-surface-variant font-semibold">
              {loading
                ? "در حال بارگذاری…"
                : `${faNumber(data?.transactions.length ?? 0)} تراکنش اخیر`}
            </span>
          </div>
          <div className="divide-y divide-outline-variant/30">
            {(data?.transactions ?? []).length === 0 && !loading ? (
              <p className="p-8 text-center text-xs text-on-surface-variant">
                هنوز تراکنشی ثبت نشده است؛ با اولین «پرداخت اجاره»، کارمزد ۸٪
                اٌوِرا در همین‌جا ثبت می‌شود.
              </p>
            ) : null}
            {(data?.transactions ?? []).map((t) => {
              const meta = TX_TYPE_META[t.type] ?? {
                label: t.type,
                icon: "receipt",
                cls: "bg-surface-container text-on-surface-variant border-outline-variant/40",
              };
              const positive = t.amount > 0;
              return (
                <div
                  key={t.id}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 hover:bg-surface-container-low/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`size-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.cls}`}
                    >
                      <span className="material-symbols-outlined text-base">
                        {meta.icon}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-on-surface flex items-center gap-2 flex-wrap">
                        {meta.label}
                        {t.reference && (
                          <span className="font-mono text-[10px] font-bold text-on-surface-variant bg-surface-container px-1.5 py-0.5 rounded">
                            {t.reference}
                          </span>
                        )}
                        {t.status === "PENDING" && (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            در انتظار تسویه
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-on-surface-variant line-clamp-1">
                        {t.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 sm:w-64">
                    <span className="text-[11px] text-on-surface-variant font-medium">
                      {faDateTime(t.createdAt)}
                    </span>
                    <span
                      className={`text-sm font-black ${positive ? "text-emerald-600" : "text-m3-error"}`}
                    >
                      {positive ? "+" : "−"}
                      {faToman(Math.abs(t.amount))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* ==================== PAYOUT MODAL ==================== */}
      {payoutOpen && (
        <div
          className="fixed inset-0 z-[90] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !payoutBusy && setPayoutOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-l from-m3-primary to-primary-container text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-xl">
                  account_balance
                </span>
                <div>
                  <p className="text-sm font-black">برداشت از درآمد اٌوِرا</p>
                  <p className="text-[10px] text-white/75">
                    تسویه آزمایشی — شبیه‌سازی واریز بانکی
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !payoutBusy && setPayoutOpen(false)}
                className="size-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
                aria-label="بستن"
              >
                <span className="material-symbols-outlined text-base">
                  close
                </span>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs flex items-center justify-between">
                <span className="text-slate-500 font-semibold">
                  موجودی قابل برداشت
                </span>
                <span className="font-black text-slate-800">
                  {faToman(data?.balance ?? 0)} تومان
                </span>
              </div>
              <div>
                <label
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                  htmlFor="payout-amount"
                >
                  مبلغ برداشت (تومان)
                </label>
                <input
                  id="payout-amount"
                  type="text"
                  inputMode="numeric"
                  value={payoutAmount}
                  onChange={(e) =>
                    setPayoutAmount(e.target.value.replace(/[^\d]/g, ""))
                  }
                  placeholder="مثلاً ۵۰۰۰۰۰"
                  className="w-full text-sm bg-white border border-slate-200 rounded-xl px-3.5 py-3 focus:border-m3-primary focus:ring-4 focus:ring-m3-primary/10 transition-all placeholder:text-slate-400 outline-none"
                />
                <div className="flex items-center gap-2 mt-2">
                  {[
                    { label: "۵۰٪ موجودی", v: Math.floor((data?.balance ?? 0) / 2) },
                    { label: "همهٔ موجودی", v: data?.balance ?? 0 },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => setPayoutAmount(String(q.v))}
                      className="px-3 py-1.5 rounded-lg bg-surface-container text-xs font-bold text-on-surface-variant hover:text-m3-primary hover:bg-surface-container-high transition-colors"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-2">
                  حداقل برداشت {faToman(MIN_PAYOUT)} تومان است.
                </p>
              </div>
              <button
                type="button"
                onClick={submitPayout}
                disabled={payoutBusy}
                className="w-full py-3 rounded-xl bg-m3-primary hover:bg-primary-container disabled:bg-m3-primary/50 text-white text-sm font-black shadow-md shadow-m3-primary/25 transition-all active:scale-[0.99] disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {payoutBusy ? (
                  <>
                    <span className="inline-block animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></span>
                    در حال ثبت برداشت…
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-lg">
                      task_alt
                    </span>
                    ثبت درخواست برداشت
                  </>
                )}
              </button>
              <p className="text-[10px] text-slate-400 text-center leading-relaxed">
                برداشت‌ها با وضعیت «در انتظار تسویه» ثبت می‌شوند و موجودی کیف
                پول اٌوِرا بلافاصله کاهیده می‌شود (شبیه‌سازی).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
