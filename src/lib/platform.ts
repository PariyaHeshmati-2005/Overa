import "server-only";
import { db } from "@/lib/db";

/**
 * Overa PLATFORM treasury account + commission helpers.
 *
 * The platform's own income (the rental commission) lives in a dedicated
 * system user (User.isPlatform = true) so the ledger stays uniform: every
 * commission is a WalletTransaction row of type PLATFORM_FEE credited to the
 * platform account, and withdrawals (برداشت درآمد اورا) are PAYOUT rows
 * debited from it. The admin console at /admin-wallet reads and manages this
 * account — no other page may touch it.
 */

/** Overa's rental commission — 8% of the rent, kept by the platform. */
export const OVERA_FEE_PERCENT = 8;

/** Commission (Toman) of a rent subtotal, rounded to whole Tomans. */
export function overaFee(subtotal: number): number {
  return Math.round((subtotal * OVERA_FEE_PERCENT) / 100);
}

/** Fixed natural key of the platform account (never shown in UI lists). */
export const PLATFORM_PHONE = "00000000000";

/**
 * Idempotently ensure the platform account exists and return it. Safe to call
 * inside or before transactions (plain findUnique/upsert on a stable key).
 */
export async function ensurePlatformAccount() {
  return db.user.upsert({
    where: { phone: PLATFORM_PHONE },
    update: {},
    create: {
      phone: PLATFORM_PHONE,
      name: "اٌوِرا (حساب پلتفرم)",
      bio: "حساب خزانه پلتفرم — دریافت کارمزد اجاره‌ها (۸٪) و تسویه برداشت‌های درآمد اورا.",
      isPlatform: true,
      isHost: false,
      isAdmin: false,
      isDemo: false,
    },
    select: { id: true, walletBalance: true },
  });
}
