"use client";

import { useEffect, useState } from "react";

/** Link polecający: Web Share API (telefon) i kopiowanie do schowka. */
export default function ShareLink({
  url,
  labels,
}: {
  url: string;
  labels: { share: string; copy: string; copied: string; shareText: string };
}) {
  const [copied, setCopied] = useState(false);
  // Po stronie serwera navigator nie istnieje: przycisk pokazujemy dopiero po załadowaniu.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare("share" in navigator), []);

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }

  return (
    <div className="row">
      <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label={labels.copy} />
      {canShare && (
        <button type="button" onClick={() => navigator.share({ text: labels.shareText, url }).catch(() => {})}>
          {labels.share}
        </button>
      )}
      <button type="button" onClick={copy}>
        {copied ? labels.copied : labels.copy}
      </button>
    </div>
  );
}
