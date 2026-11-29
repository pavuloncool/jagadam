"use client";

import { useIsPresentationTool } from "next-sanity/hooks";

/** Wyjście z podglądu, gdy strona jest otwarta poza Presentation Tool (tam podglądem steruje Studio). */
export default function DisableDraftMode({ label }: { label: string }) {
  const isPresentationTool = useIsPresentationTool();
  if (isPresentationTool !== false) return null;
  return (
    <a href="/api/draft-mode/disable" className="preview-exit">
      {label}
    </a>
  );
}
