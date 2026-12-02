import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safeNext";
import { getCurrentLegal, getStrings } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { AUTH_ERROR_KEYS } from "../_components/authErrors";
import { LEVEL_KEYS } from "../_components/levels";
import SignupForm from "./SignupForm";

const KEYS = [
  "signup.title",
  "signup.name",
  "signup.email",
  "signup.password",
  "signup.level",
  "signup.levelChoose",
  "signup.levelNote",
  "signup.levelUnknown",
  "signup.levelUnknownNote",
  ...LEVEL_KEYS,
  "signup.acceptTerms",
  "signup.acceptPrivacy",
  "signup.read",
  "signup.marketing",
  "signup.submit",
  "signup.done",
  "signup.haveAccount",
  "nav.login",
  ...AUTH_ERROR_KEYS,
] as const;

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);
  const [s, terms, privacy] = await Promise.all([
    getStrings(KEYS),
    getCurrentLegal("terms", { fresh: true }),
    getCurrentLegal("privacy", { fresh: true }),
  ]);
  if (!terms || !privacy) throw new Error("Brak aktualnego regulaminu lub polityki prywatności w Sanity");

  return (
    <main>
      <h1>{s["signup.title"]}</h1>
      <SignupForm
        siteKey={env.TURNSTILE_SITE_KEY}
        termsVersion={terms.version}
        privacyVersion={privacy.version}
        labels={s}
        next={next}
      />
      <p>
        {s["signup.haveAccount"]} <Link href={next === "/konto" ? "/logowanie" : `/logowanie?next=${encodeURIComponent(next)}`}>{s["nav.login"]}</Link>
      </p>
    </main>
  );
}
