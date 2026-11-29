import Link from "next/link";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/sanity";
import { REFERRAL_COOKIE, REFERRAL_COOKIE_DAYS } from "@/lib/referrals";
import LogoutButton from "./_components/LogoutButton";
import ReferralCapture from "./_components/ReferralCapture";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [t, session] = await Promise.all([getT(), getSession()]);
  return (
    <>
      <ReferralCapture cookie={REFERRAL_COOKIE} days={REFERRAL_COOKIE_DAYS} />
      <header>
        <nav>
          <Link href="/">{t("nav.brand")}</Link>
          <Link href="/podcasty">{t("nav.podcasts")}</Link>
          <Link href="/specjalnie-dla-ciebie">{t("nav.custom")}</Link>
          <span className="spacer" />
          {session ? (
            <>
              <Link href="/konto">{t("nav.account")}</Link>
              <LogoutButton label={t("nav.logout")} />
            </>
          ) : (
            <>
              <Link href="/logowanie">{t("nav.login")}</Link>
              <Link href="/rejestracja">{t("nav.signup")}</Link>
            </>
          )}
        </nav>
      </header>
      {children}
      <footer>
        <Link href="/regulamin">{t("legal.terms")}</Link>
        <Link href="/polityka-prywatnosci">{t("legal.privacy")}</Link>
      </footer>
    </>
  );
}
