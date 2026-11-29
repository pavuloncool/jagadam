"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Chapter = { key: string; title: string; startSec: number };

/**
 * Prosty player na czas Flow 1 (Flow 3 zastąpi go wavesurfer.js).
 * Adres nagrania to krótkotrwały podpisany URL z /api/audio/[podcastId];
 * po wygaśnięciu pobieramy nowy i wracamy do tej samej pozycji.
 */
export default function AudioPlayer({
  podcastId,
  chapters = [],
  labels,
}: {
  podcastId: string;
  chapters?: Chapter[];
  labels: { loading: string; error: string; chapters: string };
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<string>();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const resumeAt = useRef<number | null>(null);
  const retried = useRef(false);

  const loadUrl = useCallback(async () => {
    const res = await fetch(`/api/audio/${encodeURIComponent(podcastId)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const { url } = (await res.json()) as { url: string };
    setSrc(url);
  }, [podcastId]);

  useEffect(() => {
    loadUrl().catch(() => setStatus("error"));
  }, [loadUrl]);

  function onError() {
    // Najczęściej wygasły podpis: jedna próba z nowym adresem.
    if (retried.current) return setStatus("error");
    retried.current = true;
    resumeAt.current = audio.current?.currentTime ?? 0;
    loadUrl().catch(() => setStatus("error"));
  }

  function onLoaded() {
    setStatus("ready");
    retried.current = false;
    if (resumeAt.current !== null && audio.current) {
      audio.current.currentTime = resumeAt.current;
      resumeAt.current = null;
    }
  }

  function seek(sec: number) {
    if (!audio.current) return;
    audio.current.currentTime = sec;
    void audio.current.play();
  }

  return (
    <div className="player">
      {status === "loading" && <p className="muted">{labels.loading}</p>}
      {status === "error" && <p className="error">{labels.error}</p>}
      {src && (
        <audio
          ref={audio}
          src={src}
          controls
          controlsList="nodownload noplaybackrate"
          preload="metadata"
          onContextMenu={(e) => e.preventDefault()}
          onLoadedMetadata={onLoaded}
          onError={onError}
        />
      )}
      {chapters.length > 0 && (
        <details open>
          <summary>{labels.chapters}</summary>
          <ol className="chapters">
            {chapters.map((c) => (
              <li key={c.key}>
                <button type="button" className="link" onClick={() => seek(c.startSec)}>
                  {formatTime(c.startSec)} {c.title}
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

function formatTime(sec: number) {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
