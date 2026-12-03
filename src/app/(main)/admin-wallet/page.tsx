import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import SiteHeader from "@/components/layout/SiteHeader";
import M3Styles from "@/components/overa/M3Styles";
import AdminWalletClient from "./AdminWalletClient";

export const metadata: Metadata = { title: "کیف پول و درآمد اٌوِرا" };
export const dynamic = "force-dynamic";

/**
 * Overa admin-only treasury page: live platform revenue, wallet-style balance
 * with withdrawal, net income and the monthly commission chart. Managed by
 * اورا's admin — never part of any user's personal panel.
 */
export default async function AdminWalletPage() {
  const user = await getCurrentUser();

  /* -------- guest → sign in -------- */
  if (!user)
    redirect("/signin-otp?next=" + encodeURIComponent("/admin-wallet"));

  /* -------- non-admin → access denied (no data rendered at all) -------- */
  if (!user.isAdmin) {
    return (
      <>
        <SiteHeader />
        <div className="min-h-[calc(100vh-64px)] flex items-center justify-center bg-m3-background p-6">
          <M3Styles />
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/50 shadow-md p-8 max-w-md text-center flex flex-col items-center gap-4">
            <span className="size-14 rounded-2xl bg-m3-error-container text-m3-on-error-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[28px]">
                shield_lock
              </span>
            </span>
            <h1 className="text-lg font-extrabold text-on-surface">
              دسترسی فقط برای مدیران
            </h1>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              کیف پول و درآمد اٌوِرا تنها برای حساب‌های مدیر پلتفرم فعال است؛
              هیچ داده‌ای برای سایر کاربران نمایش داده نمی‌شود.
            </p>
            <Link
              className="px-5 py-2.5 rounded-xl bg-m3-primary text-white text-xs font-bold hover:bg-primary-container transition-colors"
              href="/"
            >
              بازگشت به صفحه اصلی
            </Link>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <SiteHeader />
      <AdminWalletClient
        viewer={{ id: user.id, name: user.name }}
      />
    </>
  );
}
