import Link from "next/link";
import { getSession } from "@/lib/session";
import { getT } from "@/lib/sanity";
import LogoutButton from "./_components/LogoutButton";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [t, session] = await Promise.all([getT(), getSession()]);
  return (
    <>
      <header>
        <nav>
          <Link href="/">{t("nav.brand")}</Link>
          <Link href="/podcasty">{t("nav.podcasts")}</Link>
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
