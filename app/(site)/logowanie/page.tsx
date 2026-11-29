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

export default async function LoginPage() {
  if (await getSession()) redirect("/konto");
  const s = await getStrings(KEYS);
  return (
    <main>
      <h1>{s["login.title"]}</h1>
      <LoginForm labels={s} />
      <p>
        {s["login.noAccount"]} <Link href="/rejestracja">{s["nav.signup"]}</Link>
      </p>
    </main>
  );
}
