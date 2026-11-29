"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
    __turnstileLoading?: Promise<void>;
  }
}

function loadScript() {
  window.__turnstileLoading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("turnstile script"));
    document.head.appendChild(s);
  });
  return window.__turnstileLoading;
}

export type TurnstileHandle = { reset: () => void };

type Props = { siteKey: string; onToken: (token: string | null) => void; onError?: () => void };

/**
 * Widżet Cloudflare Turnstile. Token trafia do onToken; null po wygaśnięciu lub resecie.
 * onError: widżet nie przeszedł weryfikacji albo skrypt się nie załadował (np. blokada w przeglądarce).
 */
const Turnstile = forwardRef<TurnstileHandle, Props>(
  function Turnstile({ siteKey, onToken, onError }, ref) {
    const el = useRef<HTMLDivElement>(null);
    const widgetId = useRef<string>(undefined);
    const onTokenRef = useRef(onToken);
    onTokenRef.current = onToken;
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;
    const fail = () => {
      onTokenRef.current(null);
      onErrorRef.current?.();
    };

    useImperativeHandle(ref, () => ({
      reset() {
        if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
        onTokenRef.current(null);
      },
    }));

    useEffect(() => {
      let cancelled = false;
      loadScript()
        .then(() => {
          if (cancelled || !el.current || !window.turnstile) return;
          widgetId.current = window.turnstile.render(el.current, {
            sitekey: siteKey,
            language: "pl",
            callback: (token: string) => onTokenRef.current(token),
            "expired-callback": () => onTokenRef.current(null),
            "error-callback": fail,
          });
        })
        .catch(fail);
      return () => {
        cancelled = true;
        if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      };
    }, [siteKey]);

    return <div ref={el} className="turnstile" />;
  },
);

export default Turnstile;
