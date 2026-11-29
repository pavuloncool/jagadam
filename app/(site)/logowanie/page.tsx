import Link from "next/link";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safeNext";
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

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);
  const s = await getStrings(KEYS);
  return (
    <main>
      <h1>{s["login.title"]}</h1>
      <LoginForm labels={s} next={next} />
      <p>
        {s["login.noAccount"]} <Link href={next === "/konto" ? "/rejestracja" : `/rejestracja?next=${encodeURIComponent(next)}`}>{s["nav.signup"]}</Link>
      </p>
    </main>
  );
}
