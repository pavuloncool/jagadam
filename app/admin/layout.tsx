import Link from "next/link";
import { requireAdminPage } from "@/lib/admin";
import { getAdminPulse } from "@/lib/adminPulse";
import { getT } from "@/lib/sanity";
import { studioUrl } from "@/sanity/env";
import { AdminPulse } from "./_components/AdminPulse";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireAdminPage();
  const [t, pulse] = await Promise.all([getT(), getAdminPulse()]);
  const pulseLabels = {
    home: t("admin.nav.home"),
    title: t("admin.pulse.title"),
    purchase: t("admin.pulse.purchase"),
    claims: t("admin.pulse.claims"),
    leads: t("admin.pulse.leads"),
    review: t("admin.pulse.review"),
    disputes: t("admin.pulse.disputes"),
    refresh: t("admin.pulse.refresh"),
  };
  return (
    <>
      <header>
        <nav>
          <Link href="/admin">{t("admin.nav.home")}</Link>
          <Link href="/admin/podcasty">{t("admin.nav.podcasts")}</Link>
          <Link href="/admin/kalendarz">{t("admin.nav.calendar")}</Link>
          <Link href="/admin/uzytkownicy">{t("admin.nav.users")}</Link>
          <Link href="/admin/polecenia">{t("admin.nav.referrals")}</Link>
          <Link href="/admin/zapytania">{t("admin.nav.leads")}</Link>
          <Link href="/admin/zgloszenia">{t("admin.nav.claims")}</Link>
          <a href={studioUrl} target="_blank" rel="noreferrer">
            {t("admin.nav.studio")}
          </a>
          <span className="spacer" />
          <Link href="/">{t("admin.nav.site")}</Link>
        </nav>
      </header>
      <main className="wide">
        <AdminPulse initial={pulse} labels={pulseLabels} />
        {children}
      </main>
    </>
  );
}
