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
  const raw = (await searchParams).next;
  const next = safeNext(raw);
  // Admin bez wskazanego celu ląduje w panelu, nie na koncie kursanta.
  const adminNext = raw ? next : "/admin";
  const session = await getSession();
  if (session) redirect(session.user.role === "admin" ? adminNext : next);
  const s = await getStrings(KEYS);
  return (
    <main>
      <h1>{s["login.title"]}</h1>
      <LoginForm labels={s} next={next} adminNext={adminNext} />
      <p>
        {s["login.noAccount"]} <Link href={next === "/konto" ? "/rejestracja" : `/rejestracja?next=${encodeURIComponent(next)}`}>{s["nav.signup"]}</Link>
      </p>
    </main>
  );
}
