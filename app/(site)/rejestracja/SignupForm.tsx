"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import Turnstile, { type TurnstileHandle } from "../_components/Turnstile";
import { authErrorKey, type AuthErrorKey } from "../_components/authErrors";
import { LEVEL_KEYS, type LevelKey } from "../_components/levels";
import { LEVEL_UNKNOWN } from "@/lib/levelList";

export type SignupLabels = Record<
  | "signup.name"
  | "signup.email"
  | "signup.password"
  | "signup.level"
  | "signup.levelChoose"
  | "signup.levelNote"
  | "signup.levelUnknown"
  | "signup.levelUnknownNote"
  | LevelKey
  | "signup.acceptTerms"
  | "signup.acceptPrivacy"
  | "signup.read"
  | "signup.marketing"
  | "signup.submit"
  | "signup.done"
  | AuthErrorKey,
  string
>;

export default function SignupForm({
  siteKey,
  termsVersion,
  privacyVersion,
  labels,
  next = "/konto",
}: {
  siteKey: string;
  termsVersion: string;
  privacyVersion: string;
  labels: SignupLabels;
  /** Dokąd wrócić po potwierdzeniu e-maila (np. demo, z którego przyszła osoba). */
  next?: string;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [doneEmail, setDoneEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [levelUnknown, setLevelUnknown] = useState(false);
  const turnstile = useRef<TurnstileHandle>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!f.get("level")) return setError("error.level");
    if (!f.get("terms") || !f.get("privacy")) return setError("error.legal");
    if (!token) return setError("error.turnstile");
    setBusy(true);
    setError(null);
    const email = String(f.get("email")).trim();
    try {
      const res = await fetch("/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-captcha-response": token },
        body: JSON.stringify({
          name: String(f.get("name")).trim(),
          email,
          password: String(f.get("password")),
          callbackURL: next,
          acceptTerms: termsVersion,
          acceptPrivacy: privacyVersion,
          marketing: f.get("marketing") === "on",
          declaredLevel: String(f.get("level")),
        }),
      });
      if (res.ok) return setDoneEmail(email);
      setError(await authErrorKey(res));
    } catch {
      setError("error.generic");
    } finally {
      setBusy(false);
      // Token Turnstile jest jednorazowy.
      turnstile.current?.reset();
    }
  }

  if (doneEmail) return <p className="notice">{labels["signup.done"].replace("{email}", doneEmail)}</p>;

  return (
    <form onSubmit={onSubmit} className="form">
      <label>
        {labels["signup.name"]}
        <input name="name" required autoComplete="given-name" maxLength={100} />
      </label>
      <label>
        {labels["signup.email"]}
        <input name="email" type="email" required autoComplete="email" />
      </label>
      <label>
        {labels["signup.password"]}
        <input name="password" type="password" required minLength={8} autoComplete="new-password" />
      </label>

      <label>
        {labels["signup.level"]}
        <select name="level" required defaultValue="" onChange={(e) => setLevelUnknown(e.target.value === LEVEL_UNKNOWN)}>
          <option value="" disabled>
            {labels["signup.levelChoose"]}
          </option>
          {LEVEL_KEYS.map((k) => (
            <option key={k} value={k.slice("level.".length)}>
              {labels[k]}
            </option>
          ))}
          <option value={LEVEL_UNKNOWN}>{labels["signup.levelUnknown"]}</option>
        </select>
      </label>
      <p className="muted">{labels[levelUnknown ? "signup.levelUnknownNote" : "signup.levelNote"]}</p>

      <label className="check">
        <input type="checkbox" name="terms" required />
        <span>
          {labels["signup.acceptTerms"]} (
          <Link href="/regulamin" target="_blank">
            {labels["signup.read"]}
          </Link>
          )
        </span>
      </label>
      <label className="check">
        <input type="checkbox" name="privacy" required />
        <span>
          {labels["signup.acceptPrivacy"]} (
          <Link href="/polityka-prywatnosci" target="_blank">
            {labels["signup.read"]}
          </Link>
          )
        </span>
      </label>
      <label className="check">
        <input type="checkbox" name="marketing" />
        <span>{labels["signup.marketing"]}</span>
      </label>

      <Turnstile
        ref={turnstile}
        siteKey={siteKey}
        onToken={(t) => {
          setToken(t);
          if (t) setError((e) => (e === "error.turnstile" ? null : e));
        }}
        onError={() => setError("error.turnstile")}
      />

      {error && (
        <p className="error" role="alert">
          {labels[error]}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {labels["signup.submit"]}
      </button>
    </form>
  );
}
