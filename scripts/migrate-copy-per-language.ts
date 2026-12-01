// Migracja „Teksty stron”: stary dokument copyX (pole = {_type: "localeText", pl, uk, en})
// → dokumenty copyX-pl, copyX-uk, copyX-en (pole = zwykły string, `language`). Także wersje robocze
// (drafts.copyX → drafts.copyX-pl…), więc niepublikowane zmiany zostają szkicami.
//
// Domyślnie dry-run (nic nie zapisuje). Zapis: --apply. Jeden dokument: --only copyLogin.
//   npx sanity exec scripts/migrate-copy-per-language.ts --with-user-token
//   npx sanity exec scripts/migrate-copy-per-language.ts --with-user-token -- --apply --only copyLogin
//
// Każdy dokument w jednej transakcji: utwórz nowe + usuń stary. Stare i nowe naraz się nie zmieszczą
// (limit 2000 atrybutów na planie Free), dlatego nie da się ich trzymać obok siebie. Idempotentny:
// gdy starego dokumentu już nie ma, nie robi nic. Puste wartości = brak pola.
import { getCliClient } from "sanity/cli";
import { COPY_DOCS, COPY_INDEX, COPY_LANGUAGES, copyDocId } from "../sanity/copyFields";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
const client = getCliClient({ apiVersion: "2024-01-01" }).withConfig({ perspective: "raw", useCdn: false });

type Doc = Record<string, unknown> & { _id: string; _type: string };
const TYPES = COPY_DOCS.map((d) => d.type).filter((t) => !only || t === only);
const LANGS = COPY_LANGUAGES.map((l) => l.id);
const KNOWN = new Map(COPY_DOCS.map((d) => [d.type, new Set([...COPY_INDEX.values()].filter((v) => v.type === d.type).map((v) => v.name))]));

// --- Szacunek atrybutów: unikalne pary (ścieżka, typ) w całym datasecie --------------------------
function attrs(value: unknown, path: string, out: Set<string>) {
  if (Array.isArray(value)) {
    out.add(`${path}:array`);
    for (const v of value) attrs(v, `${path}[]`, out);
  } else if (value && typeof value === "object") {
    out.add(`${path}:object`);
    for (const [k, v] of Object.entries(value)) attrs(v, path ? `${path}.${k}` : k, out);
  } else out.add(`${path}:${typeof value}`);
}

function convert(old: Doc) {
  const draft = old._id.startsWith("drafts.");
  const out: Doc[] = [];
  const unknownFields: string[] = [];
  for (const lang of LANGS) {
    const doc: Doc = { _id: (draft ? "drafts." : "") + copyDocId(old._type, lang), _type: old._type, language: lang };
    let n = 0;
    for (const [name, value] of Object.entries(old)) {
      if (name.startsWith("_")) continue;
      if (!KNOWN.get(old._type)?.has(name)) {
        if (lang === "pl") unknownFields.push(name);
      }
      if (typeof value === "string") {
        // Pole już płaskie (nie powinno się zdarzyć): traktujemy jak polski.
        if (lang === "pl" && value) ((doc[name] = value), n++);
      } else if (value && typeof value === "object") {
        const text = (value as Record<string, unknown>)[lang];
        if (typeof text === "string" && text !== "") ((doc[name] = text), n++);
      }
    }
    // Polski zawsze; inne języki tylko z treścią (pusty dokument Studio utworzy samo przy edycji).
    if (lang === "pl" || n > 0) out.push(Object.assign(doc, { __fields: n }));
  }
  return { out, unknownFields };
}

async function main() {
  const all = await client.fetch<Doc[]>(`*`);
  const oldDocs = all.filter((d) => TYPES.includes(d._type) && !d.language && TYPES.some((t) => d._id === t || d._id === `drafts.${t}`));
  const before = new Set<string>();
  for (const d of all) attrs(d, "", before);

  const created: Doc[] = [];
  const plan: { type: string; old: string[]; create: Doc[] }[] = [];
  for (const type of TYPES) {
    const olds = oldDocs.filter((d) => d._type === type);
    if (!olds.length) continue;
    const create = olds.flatMap((d) => {
      const { out, unknownFields } = convert(d);
      if (unknownFields.length) console.warn(`! ${d._id}: pola spoza copyFields.ts (przeniesione mimo to): ${unknownFields.join(", ")}`);
      return out;
    });
    plan.push({ type, old: olds.map((d) => d._id), create });
    created.push(...create);
  }

  const oldIds = new Set(plan.flatMap((p) => p.old));
  const after = new Set<string>();
  for (const d of all) if (!oldIds.has(d._id)) attrs(d, "", after);
  for (const d of created) {
    const { __fields, ...clean } = d;
    attrs(clean, "", after);
  }

  // Pola zdefiniowane w copyFields.ts, których brakuje w danych po migracji (do uzupełnienia copy-apply).
  const missing: string[] = [];
  for (const [key, { type, name }] of COPY_INDEX) {
    if (!TYPES.includes(type)) continue;
    const pl = created.find((d) => d._id === copyDocId(type, "pl")) ?? all.find((d) => d._id === copyDocId(type, "pl"));
    if (!pl || !(name in pl)) missing.push(`${type}: ${key}`);
  }

  console.log(apply ? "TRYB: --apply (zapis)" : "TRYB: dry-run (bez zapisu)");
  for (const p of plan) {
    console.log(`${p.type}: usuń ${p.old.join(", ")} → utwórz ${p.create.map((d) => `${d._id} (${d.__fields} pól)`).join(", ")}`);
  }
  console.log(`Dokumenty: ${oldIds.size} starych → ${created.length} nowych; pól z treścią: ${created.reduce((s, d) => s + (d.__fields as number), 0)}`);
  console.log(`Atrybuty (szacunek lokalny): teraz ${before.size} → po migracji ${after.size}`);
  if (missing.length) console.log(`Brak treści dla ${missing.length} pól z copyFields.ts (nowe, jeszcze niewgrane):\n  ${missing.join("\n  ")}`);
  if (!plan.length) console.log("Nic do zrobienia (stare dokumenty już zmigrowane).");

  if (!apply) return;
  for (const p of plan) {
    const tx = client.transaction();
    for (const d of p.create) {
      const { __fields, ...clean } = d;
      tx.createOrReplace(clean as Doc);
    }
    for (const id of p.old) tx.delete(id);
    await tx.commit({ visibility: "sync" });
    console.log(`✓ ${p.type}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
