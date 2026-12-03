"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type WaveSurfer from "wavesurfer.js";
import type RegionsPlugin from "wavesurfer.js/dist/plugins/regions.esm.js";
import type { Region } from "wavesurfer.js/dist/plugins/regions.esm.js";
import type { PlayerLabels } from "@/lib/playerLabels";

type Chapter = { key: string; title: string; startSec: number };

/** Najkrótszy sensowny fragment do zapętlenia: 0,5 s, a przy krótkich nagraniach 5% długości. */
function minRegion(duration: number) {
  return Math.min(0.5, duration * 0.05);
}
const REGION_COLOR = "rgba(59, 130, 246, 0.25)";
/** Pauza w trybie shadowing: długość fragmentu × ten mnożnik (czas na powtórzenie na głos). */
const SHADOW_PAUSE_FACTOR = 1.2;

/** Końcówka nagrania, od której nie wznawiamy (zaczynamy od początku): 5 s, a przy krótkich nagraniach 10% długości. */
function nearEnd(duration: number) {
  return Math.min(5, duration * 0.1);
}

/**
 * Player wavesurfer.js + Regions: przewijanie po fali (klik albo przeciągnięcie), prędkość 0,75× / 1×,
 * zapętlanie zaznaczonego fragmentu (zaznacza się tylko w trybie „Zaznacz fragment”, żeby gesty się nie myliły) i tryb shadowing (fragment → pauza na powtórzenie → fragment).
 * Adres nagrania to krótkotrwały podpisany URL z /api/audio/[podcastId]. wavesurfer pobiera plik
 * raz (do fali) i odtwarza go z lokalnego bloba, więc wygaśnięcie podpisu nie przerywa słuchania;
 * gdyby odtwarzanie jednak padło, pobieramy nowy URL i wracamy do tej samej pozycji.
 * Z saveProgress pozycja trafia do /api/progress przy każdej pauzie i przy zamknięciu karty.
 */
export default function AudioPlayer({
  podcastId,
  chapters = [],
  labels,
  initialPosition = 0,
  saveProgress = false,
}: {
  podcastId: string;
  chapters?: Chapter[];
  labels: PlayerLabels;
  initialPosition?: number;
  saveProgress?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const ws = useRef<WaveSurfer | null>(null);
  const region = useRef<Region | null>(null);
  const shadowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPause = useRef(false);
  const retried = useRef(false);
  const lastSaved = useRef<number | null>(null);
  /** Zapis pozycji dopiero po załadowaniu i ustawieniu zapisanej pozycji: wcześniej getCurrentTime() = 0 nadpisałoby zapis. */
  const loaded = useRef(false);
  const mode = useRef<"none" | "loop" | "shadow">("none");
  const regionsPlugin = useRef<ReturnType<typeof RegionsPlugin.create> | null>(null);
  const disableSelection = useRef<(() => void) | null>(null);

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [hasRegion, setHasRegion] = useState(false);
  const [loopMode, setLoopMode] = useState<"none" | "loop" | "shadow">("none");
  const [selecting, setSelecting] = useState(false);

  const fetchUrl = useCallback(async () => {
    const res = await fetch(`/api/audio/${encodeURIComponent(podcastId)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    return ((await res.json()) as { url: string }).url;
  }, [podcastId]);

  const save = useCallback(
    (beacon = false) => {
      if (!saveProgress || !ws.current || !loaded.current) return;
      const d = ws.current.getDuration();
      const t = ws.current.getCurrentTime();
      // Dosłuchane do końca: następnym razem od początku.
      const position = d > 0 && t >= d - nearEnd(d) ? 0 : Math.floor(t);
      if (position === lastSaved.current) return;
      lastSaved.current = position;
      const body = JSON.stringify({ podcastId, position });
      if (beacon && navigator.sendBeacon) {
        navigator.sendBeacon("/api/progress", new Blob([body], { type: "application/json" }));
      } else {
        void fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true });
      }
    },
    [podcastId, saveProgress],
  );

  const clearShadowTimer = () => {
    if (shadowTimer.current) clearTimeout(shadowTimer.current);
    shadowTimer.current = null;
  };

  useEffect(() => {
    let cancelled = false;
    let instance: WaveSurfer | null = null;

    (async () => {
      const [{ default: WaveSurferCtor }, { default: RegionsPlugin }, url] = await Promise.all([
        import("wavesurfer.js"),
        import("wavesurfer.js/dist/plugins/regions.esm.js"),
        fetchUrl(),
      ]);
      if (cancelled || !container.current || !audio.current) return;

      const regions = RegionsPlugin.create();
      regionsPlugin.current = regions;
      instance = WaveSurferCtor.create({
        container: container.current,
        media: audio.current,
        url,
        height: 64,
        // Kolory czytelne w jasnym i ciemnym motywie (canvas nie bierze zmiennych CSS).
        waveColor: "#9ca3af",
        progressColor: "#2563eb",
        cursorColor: "#ef4444",
        cursorWidth: 2,
        dragToSeek: true,
        plugins: [regions],
      });
      ws.current = instance;

      regions.on("region-created", (r) => {
        for (const other of regions.getRegions()) if (other !== r) other.remove();
        if (r.end - r.start < minRegion(instance?.getDuration() ?? 0)) {
          r.remove();
          return;
        }
        region.current = r;
        setHasRegion(true);
      });
      regions.on("region-removed", (r) => {
        if (region.current === r) {
          region.current = null;
          setHasRegion(false);
        }
      });

      instance.on("ready", (d) => {
        setDuration(d);
        setStatus("ready");
        if (initialPosition > 0 && initialPosition < d - nearEnd(d)) instance?.setTime(initialPosition);
        lastSaved.current = initialPosition;
        loaded.current = true;
      });
      instance.on("play", () => setPlaying(true));
      instance.on("pause", () => {
        setPlaying(false);
        if (!autoPause.current) save();
      });
      instance.on("error", () => {
        // Najczęściej wygasły podpis: jedna próba z nowym adresem, od tej samej pozycji.
        if (retried.current || !audio.current) return setStatus("error");
        retried.current = true;
        const at = audio.current.currentTime;
        const wasPlaying = !audio.current.paused;
        fetchUrl()
          .then((fresh) => {
            if (!audio.current) return;
            audio.current.src = fresh;
            audio.current.currentTime = at;
            if (wasPlaying) void audio.current.play();
          })
          .catch(() => setStatus("error"));
      });
      instance.on("timeupdate", (t) => {
        setTime(t);
        const r = region.current;
        if (!r || mode.current === "none" || !instance?.isPlaying()) return;
        if (t < r.end) return;
        if (mode.current === "loop") {
          instance.setTime(r.start);
          return;
        }
        // Shadowing: pauza na powtórzenie, potem fragment od początku.
        autoPause.current = true;
        instance.pause();
        instance.setTime(r.start);
        clearShadowTimer();
        shadowTimer.current = setTimeout(
          () => {
            shadowTimer.current = null;
            autoPause.current = false;
            void ws.current?.play();
          },
          (r.end - r.start) * SHADOW_PAUSE_FACTOR * 1000,
        );
      });
      audio.current.addEventListener("canplay", () => {
        retried.current = false;
      });
    })().catch(() => !cancelled && setStatus("error"));

    return () => {
      cancelled = true;
      loaded.current = false;
      disableSelection.current?.();
      disableSelection.current = null;
      regionsPlugin.current = null;
      clearShadowTimer();
      instance?.destroy();
      ws.current = null;
    };
  }, [fetchUrl, initialPosition, save]);

  useEffect(() => {
    if (!saveProgress) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") save(true);
    };
    const onPageHide = () => save(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [save, saveProgress]);

  function togglePlay() {
    const w = ws.current;
    if (!w) return;
    if (shadowTimer.current) {
      // Użytkownik przerywa pauzę shadowingu.
      clearShadowTimer();
      autoPause.current = false;
      save();
      return;
    }
    autoPause.current = false;
    if (w.isPlaying()) w.pause();
    else {
      const r = region.current;
      if (r && mode.current !== "none" && (w.getCurrentTime() < r.start || w.getCurrentTime() >= r.end)) {
        w.setTime(r.start);
      }
      void w.play();
    }
  }

  function seek(sec: number) {
    const w = ws.current;
    if (!w) return;
    clearShadowTimer();
    autoPause.current = false;
    w.setTime(sec);
    void w.play();
  }

  function changeRate(next: number) {
    ws.current?.setPlaybackRate(next, true);
    setRate(next);
  }

  function changeMode(next: "none" | "loop" | "shadow") {
    mode.current = next;
    setLoopMode(next);
    if (next !== "shadow") {
      clearShadowTimer();
      autoPause.current = false;
    }
  }

  /** Tryb zaznaczania: przeciągnięcie po fali zaznacza fragment (i przesuwa jego brzegi); poza nim fala tylko przewija. */
  function changeSelecting(on: boolean) {
    const w = ws.current;
    const regions = regionsPlugin.current;
    if (!w || !regions) return;
    disableSelection.current?.();
    disableSelection.current = on ? regions.enableDragSelection({ color: REGION_COLOR }) : null;
    w.setOptions({ dragToSeek: !on });
    const r = region.current;
    if (r) {
      r.setOptions({ drag: on, resize: on });
      // Poza trybem fragment nie łapie gestów: klik i przeciągnięcie po nim przewijają jak reszta fali.
      if (r.element) r.element.style.pointerEvents = on ? "" : "none";
    }
    setSelecting(on);
  }

  function clearSelection() {
    region.current?.remove();
    changeMode("none");
  }

  const paused = !playing && !shadowTimer.current;

  return (
    <div className="player">
      {status === "loading" && <p className="muted">{labels["player.loading"]}</p>}
      {status === "error" && <p className="error">{labels["player.error"]}</p>}
      {/* Bez natywnych kontrolek i bez pobierania: sterowanie tylko przez przyciski poniżej. */}
      <audio ref={audio} preload="metadata" controlsList="nodownload" onContextMenu={(e) => e.preventDefault()} />
      <div ref={container} className="wave" onContextMenu={(e) => e.preventDefault()} />

      {status === "ready" && (
        <>
          <div className="row">
            <button type="button" onClick={togglePlay}>
              {paused ? labels["player.play"] : labels["player.pause"]}
            </button>
            <button type="button" onClick={() => seek(Math.max(0, (ws.current?.getCurrentTime() ?? 0) - 5))}>
              {labels["player.back5"]}
            </button>
            <span className="muted">
              {formatTime(time)} / {formatTime(duration)}
            </span>
            <span className="spacer" />
            <span>{labels["player.speed"]}</span>
            {[0.75, 1].map((r) => (
              <button key={r} type="button" aria-pressed={rate === r} onClick={() => changeRate(r)}>
                {String(r).replace(".", ",")}×
              </button>
            ))}
          </div>

          <div className="row">
            <button type="button" aria-pressed={selecting} onClick={() => changeSelecting(!selecting)}>
              {selecting ? labels["player.selectDone"] : labels["player.selectStart"]}
            </button>
            <span className="muted">{selecting ? labels["player.selectingHint"] : labels["player.selectHint"]}</span>
          </div>
          {hasRegion && (
            <div className="row">
              <label className="check">
                <input
                  type="checkbox"
                  checked={loopMode === "loop"}
                  onChange={(e) => changeMode(e.target.checked ? "loop" : "none")}
                />{" "}
                {labels["player.loop"]}
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={loopMode === "shadow"}
                  onChange={(e) => changeMode(e.target.checked ? "shadow" : "none")}
                />{" "}
                {labels["player.shadowing"]}
              </label>
              <button type="button" onClick={clearSelection}>
                {labels["player.clearSelection"]}
              </button>
            </div>
          )}
        </>
      )}

      {chapters.length > 0 && (
        <details open>
          <summary>{labels["player.chapters"]}</summary>
          <ol className="chapters">
            {chapters.map((c) => (
              <li key={c.key}>
                <button type="button" className="link" disabled={status !== "ready"} onClick={() => seek(c.startSec)}>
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
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
