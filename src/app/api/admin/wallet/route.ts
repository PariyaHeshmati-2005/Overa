import { db } from "@/lib/db";
import { jsonError, jsonOk, requireAdmin } from "@/lib/api";
import { ensurePlatformAccount, OVERA_FEE_PERCENT } from "@/lib/platform";
import { isoToJalali, jalaliMonthLabel } from "@/lib/jalali";

/**
 * GET /api/admin/wallet — the OVERA PLATFORM treasury («کیف پول و درآمد
 * اٌوِرا»): live balance, gross commission revenue, payouts, net income and
 * the per-month commission chart (last 12 months, Jalali labels). Admin-only.
 */
export async function GET() {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const platform = await ensurePlatformAccount();

  const [feeAgg, payoutAgg, gmvAgg, pendingPayoutAgg, settledRentals, txs] =
    await Promise.all([
      // Gross revenue = every PLATFORM_FEE commission row (positive credits).
      db.walletTransaction.aggregate({
        where: {
          userId: platform.id,
          type: "PLATFORM_FEE",
          status: "COMPLETED",
          amount: { gt: 0 },
        },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      // Payouts already executed from the treasury.
      db.walletTransaction.aggregate({
        where: { userId: platform.id, type: "PAYOUT", status: "COMPLETED" },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      // Context: total rent volume that generated commissions (host credits).
      db.walletTransaction.aggregate({
        where: {
          type: "RENTAL_PAYMENT",
          status: "COMPLETED",
          amount: { gt: 0 },
        },
        _sum: { amount: true },
      }),
      // Payout requests still pending (سابقهٔ برداشت در جریان).
      db.walletTransaction.aggregate({
        where: { userId: platform.id, type: "PAYOUT", status: "PENDING" },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      db.reservation.count({
        where: { rentPaidAt: { not: null } },
      }),
      // Ledger for the statement table.
      db.walletTransaction.findMany({
        where: { userId: platform.id },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
    ]);

  const totalRevenue = feeAgg._sum.amount ?? 0;
  const totalPayouts = Math.abs(payoutAgg._sum.amount ?? 0);
  const pendingPayouts = Math.abs(pendingPayoutAgg._sum.amount ?? 0);

  /* ---- Monthly commission chart (last 12 months, Jalali labels) ---- */
  const monthKeys: string[] = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  const chartStart = new Date(
    Number(monthKeys[0].split("-")[0]),
    Number(monthKeys[0].split("-")[1]) - 1,
    1,
  );
  const feeRows = await db.walletTransaction.findMany({
    where: {
      userId: platform.id,
      type: "PLATFORM_FEE",
      status: "COMPLETED",
      createdAt: { gte: chartStart },
    },
    select: { amount: true, createdAt: true },
  });
  const bucket = new Map<string, number>(monthKeys.map((k) => [k, 0]));
  for (const row of feeRows) {
    const d = row.createdAt;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (bucket.has(key)) bucket.set(key, (bucket.get(key) ?? 0) + row.amount);
  }
  const monthly = monthKeys.map((key) => {
    const [gy, gm] = key.split("-").map(Number);
    const { jy, jm } = isoToJalali(`${key}-01`);
    void gy;
    void gm;
    return {
      key,
      label: jalaliMonthLabel(jy, jm),
      revenue: bucket.get(key) ?? 0,
    };
  });
  const thisMonth = monthly[monthly.length - 1]?.revenue ?? 0;
  const lastMonth = monthly[monthly.length - 2]?.revenue ?? 0;
  const bestMonth = monthly.reduce(
    (best, m) => (m.revenue > best.revenue ? m : best),
    monthly[0] ?? { key: "", label: "—", revenue: 0 },
  );

  return jsonOk({
    balance: platform.walletBalance,
    totalRevenue,
    totalPayouts,
    pendingPayouts,
    netIncome: totalRevenue - totalPayouts,
    feePercent: OVERA_FEE_PERCENT,
    commissionCount: feeAgg._count._all,
    settledRentals,
    gmv: gmvAgg._sum.amount ?? 0,
    avgCommissionPerRental:
      settledRentals > 0 ? Math.round(totalRevenue / settledRentals) : 0,
    thisMonth,
    lastMonth,
    bestMonth,
    monthly,
    transactions: txs,
    notice:
      "درآمد اٌوِرا = کارمزد ۸٪ اجاره‌ها (دفتر درون‌برنامه‌ای). تا اتصال درگاه واقعی، همه عملیات شبیه‌سازی هستند.",
  });
}

/**
 * POST /api/admin/wallet — { action: "payout", amount } withdraw from the
 * Overa revenue wallet (test/sandbox; executed as a PENDING PAYOUT ledger row,
 * settled by the operator like the user-side payout).
 */
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  if (action === "payout") {
    const platform = await ensurePlatformAccount();
    const amount = Math.floor(Number(body.amount) || 0);
    if (amount < 100_000)
      return jsonError("حداقل مبلغ برداشت ۱۰۰,۰۰۰ تومان است.");
    if (amount > platform.walletBalance) return jsonError("موجودی کافی نیست.");
    await db.$transaction([
      db.walletTransaction.create({
        data: {
          userId: platform.id,
          type: "PAYOUT",
          amount: -amount,
          status: "PENDING",
          description:
            "برداشت درآمد اٌوِرا به حساب بانکی مدیر — حالت شبیه‌سازی؛ تسویه توسط اپراتور انجام می‌شود.",
        },
      }),
      db.user.update({
        where: { id: platform.id },
        data: { walletBalance: { decrement: amount } },
      }),
    ]);
    await db.auditLog.create({
      data: {
        actorId: auth.user.id,
        action: "OVERA_WALLET_PAYOUT",
        entityType: "User",
        entityId: platform.id,
        meta: JSON.stringify({ amount }),
      },
    });
    return jsonOk(
      { ok: true, notice: "درخواست برداشت درآمد اٌوِرا ثبت شد (شبیه‌سازی)." },
      201,
    );
  }

  return jsonError("کنش نامعتبر است.");
}
