import { env } from "cloudflare:workers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentLegal, getStrings } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { AUTH_ERROR_KEYS } from "../_components/authErrors";
import SignupForm from "./SignupForm";

const KEYS = [
  "signup.title",
  "signup.name",
  "signup.email",
  "signup.password",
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

export default async function SignupPage() {
  if (await getSession()) redirect("/konto");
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
      />
      <p>
        {s["signup.haveAccount"]} <Link href="/logowanie">{s["nav.login"]}</Link>
      </p>
    </main>
  );
}
