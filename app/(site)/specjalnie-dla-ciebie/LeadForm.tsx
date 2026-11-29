"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import Turnstile, { type TurnstileHandle } from "../_components/Turnstile";
import type { LEAD_FORM_KEYS } from "./keys";

type Key = (typeof LEAD_FORM_KEYS)[number];
const LEVELS = ["A2", "B1", "B2", "C1", "unknown"] as const;

export default function LeadForm({
  siteKey,
  privacyVersion,
  labels,
  defaults,
}: {
  siteKey: string;
  privacyVersion: string;
  labels: Record<Key, string>;
  defaults: { name?: string; email?: string };
}) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<Key | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const turnstile = useRef<TurnstileHandle>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!f.get("privacy")) return setError("lead.errPrivacy");
    if (!token) return setError("error.turnstile");
    setBusy(true);
    setError(null);
    const email = String(f.get("email")).trim();
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: f.get("name"),
          email,
          goal: f.get("goal"),
          industry: f.get("industry"),
          level: f.get("level"),
          podcasts: Number(f.get("podcasts")),
          lessons: Number(f.get("lessons")),
          message: f.get("message"),
          privacy: privacyVersion,
          token,
        }),
      });
      if (res.ok) return setDone(email);
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error && body.error in labels ? (body.error as Key) : "error.generic");
    } catch {
      setError("error.generic");
    } finally {
      setBusy(false);
      turnstile.current?.reset();
    }
  }

  if (done) return <p className="notice">{labels["lead.done"].replace("{email}", done)}</p>;

  return (
    <form onSubmit={onSubmit} className="form">
      <label>
        {labels["lead.name"]}
        <input name="name" required maxLength={100} autoComplete="given-name" defaultValue={defaults.name} />
      </label>
      <label>
        {labels["lead.email"]}
        <input name="email" type="email" required autoComplete="email" defaultValue={defaults.email} />
      </label>
      <label>
        {labels["lead.goal"]}
        <textarea name="goal" required rows={3} maxLength={1000} placeholder={labels["lead.goalHint"]} />
      </label>
      <label>
        {labels["lead.industry"]}
        <input name="industry" maxLength={200} />
      </label>
      <label>
        {labels["lead.level"]}
        <select name="level" required defaultValue="">
          <option value="" disabled />
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {labels[`lead.level.${l}`]}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <label>
          {labels["lead.podcasts"]}
          <input name="podcasts" type="number" min={0} max={50} defaultValue={1} required />
        </label>
        <label>
          {labels["lead.lessons"]}
          <input name="lessons" type="number" min={0} max={50} defaultValue={1} required />
        </label>
      </div>
      <p className="muted">{labels["lead.countsHint"]}</p>
      <label>
        {labels["lead.message"]}
        <textarea name="message" rows={4} maxLength={2000} />
      </label>
      <label className="check">
        <input type="checkbox" name="privacy" required />
        <span>
          {labels["lead.privacy"]} (
          <Link href="/polityka-prywatnosci" target="_blank">
            {labels["signup.read"]}
          </Link>
          )
        </span>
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
        {labels["lead.submit"]}
      </button>
    </form>
  );
}
