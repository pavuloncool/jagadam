"use client";

import { useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { VisualEditing, useVisualEditingEnvironment } from "@sanity/visual-editing/react";
import type { HistoryAdapter } from "@sanity/visual-editing";

/**
 * Nakładki „kliknij, aby edytować” w trybie podglądu. Synchronizuje adres z Presentation Tool
 * i odświeża stronę po każdej zmianie w Studio.
 */
export default function PreviewEditing({ exitLabel }: { exitLabel: string }) {
  const environment = useVisualEditingEnvironment();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const navigateRef = useRef<Parameters<HistoryAdapter["subscribe"]>[0] | undefined>(undefined);

  const history = useMemo<HistoryAdapter>(
    () => ({
      subscribe: (navigate) => {
        navigateRef.current = navigate;
        return () => {
          navigateRef.current = undefined;
        };
      },
      update: (u) => {
        if (u.type === "push") router.push(u.url);
        else if (u.type === "replace") router.replace(u.url);
        else if (u.type === "pop") router.back();
      },
    }),
    [router],
  );

  useEffect(() => {
    const qs = searchParams.toString();
    navigateRef.current?.({ type: "push", url: qs ? `${pathname}?${qs}` : pathname });
  }, [pathname, searchParams]);

  return (
    <>
      <VisualEditing
        portal
        history={history}
        refresh={() =>
          new Promise<void>((resolve) => {
            router.refresh();
            setTimeout(resolve, 1000);
          })
        }
      />
      {/* Poza Studio: wyjście z podglądu. W Presentation Tool podglądem steruje Studio. */}
      {environment === "standalone" && (
        <a href="/api/draft-mode/disable" className="preview-exit">
          {exitLabel}
        </a>
      )}
    </>
  );
}
