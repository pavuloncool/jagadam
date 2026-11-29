import { PortableText } from "@portabletext/react";
import type { PortableTextBlock } from "@portabletext/types";
import { notFound } from "next/navigation";
import { getCurrentLegal, getT, pick, type LegalKind } from "@/lib/sanity";

export default async function LegalPage({ kind }: { kind: LegalKind }) {
  const [t, doc] = await Promise.all([getT(), getCurrentLegal(kind)]);
  if (!doc) notFound();
  return (
    <main>
      <h1>{pick(doc.title)}</h1>
      <p className="muted">{t("legal.version", { version: doc.version, date: doc.effectiveFrom })}</p>
      <PortableText value={(pick(doc.body) ?? []) as PortableTextBlock[]} />
    </main>
  );
}
