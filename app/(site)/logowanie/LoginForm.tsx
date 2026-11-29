"use client";

import { useState } from "react";
import { authErrorKey, type AuthErrorKey } from "../_components/authErrors";

export type LoginLabels = Record<"login.email" | "login.password" | "login.submit" | AuthErrorKey, string>;

export default function LoginForm({ labels, next, adminNext }: { labels: LoginLabels; next: string; adminNext: string }) {
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(f.get("email")).trim(),
          password: String(f.get("password")),
          callbackURL: next,
        }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { user?: { role?: string } } | null;
        window.location.href = data?.user?.role === "admin" ? adminNext : next;
        return;
      }
      setError(await authErrorKey(res));
    } catch {
      setError("error.generic");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="form">
      <label>
        {labels["login.email"]}
        <input name="email" type="email" required autoComplete="email" />
      </label>
      <label>
        {labels["login.password"]}
        <input name="password" type="password" required autoComplete="current-password" />
      </label>
      {error && (
        <p className="error" role="alert">
          {labels[error]}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {labels["login.submit"]}
      </button>
    </form>
  );
}
