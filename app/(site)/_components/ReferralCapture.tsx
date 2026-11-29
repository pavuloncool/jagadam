"use client";

import { useEffect } from "react";

/** Wejście z linku polecającego (?kod=JULIA100): zapamiętuje kod w cookie na 30 dni. */
export default function ReferralCapture({ cookie, days }: { cookie: string; days: number }) {
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("kod")?.trim().toUpperCase();
    if (!code || !/^[A-Z0-9-]{3,40}$/.test(code)) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${cookie}=${encodeURIComponent(code)}; Max-Age=${days * 86400}; Path=/; SameSite=Lax${secure}`;
  }, [cookie, days]);
  return null;
}
