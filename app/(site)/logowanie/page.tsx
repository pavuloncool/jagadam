import Link from "next/link";
import { redirect } from "next/navigation";
import { getStrings } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import { AUTH_ERROR_KEYS } from "../_components/authErrors";
import LoginForm from "./LoginForm";

const KEYS = [
  "login.title",
  "login.email",
  "login.password",
  "login.submit",
  "login.noAccount",
  "nav.signup",
  ...AUTH_ERROR_KEYS,
] as const;

/** Tylko ścieżki lokalne: chroni przed przekierowaniem na obcą domenę (open redirect). */
function safeNext(v?: string) {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/konto";
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);
  const s = await getStrings(KEYS);
  return (
    <main>
      <h1>{s["login.title"]}</h1>
      <LoginForm labels={s} next={next} />
      <p>
        {s["login.noAccount"]} <Link href="/rejestracja">{s["nav.signup"]}</Link>
      </p>
    </main>
  );
}
