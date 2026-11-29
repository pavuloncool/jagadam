// Przenosi teksty z pojedynczych dokumentów uiString do dokumentów „Teksty stron” (sanity/copyFields.ts).
// Uruchom (z zalogowanym CLI Sanity):
//   npx sanity exec scripts/migrate-copy-to-pages.ts --with-user-token            # podgląd, nic nie zapisuje
//   npx sanity exec scripts/migrate-copy-to-pages.ts --with-user-token -- --write # zapis dokumentów stron
//   npx sanity exec scripts/migrate-copy-to-pages.ts --with-user-token -- --delete-old
//       # usuwa stare uiString (tylko gdy każdy ma już swoje pole w dokumentach stron)
import { getCliClient } from "sanity/cli";
import { COPY_DOCS, COPY_INDEX, fieldName } from "../sanity/copyFields";

type Localized = { pl?: string; uk?: string };
const client = getCliClient({ apiVersion: "2026-11-01" });
const args = process.argv.slice(2);

async function main() {
  const rows = await client.fetch<{ _id: string; key: string; value?: Localized }[]>(
    `*[_type == "uiString" && !(_id in path("drafts.**"))]{_id, key, value}`,
  );
  const drafts = await client.fetch<string[]>(`*[_type == "uiString" && _id in path("drafts.**")]._id`);
  const byKey = new Map(rows.map((r) => [r.key, r]));

  const orphan = rows.filter((r) => !COPY_INDEX.has(r.key)).map((r) => r.key);
  const absent = [...COPY_INDEX.keys()].filter((k) => !byKey.has(k));
  console.log(`uiString: ${rows.length} opublikowanych, ${drafts.length} szkiców; pól w copyFields: ${COPY_INDEX.size}`);
  if (drafts.length) console.log(`Uwaga: nieopublikowane szkice (nie przenoszę): ${drafts.join(", ")}`);
  if (orphan.length) console.log(`Bez miejsca w copyFields.ts: ${orphan.join(", ")}`);
  if (absent.length) console.log(`Brak w Sanity (pole zostanie puste): ${absent.join(", ")}`);

  if (args.includes("--delete-old")) {
    const existing = await client.fetch<Record<string, unknown>[]>(`*[_type in $types && !(_id in path("drafts.**"))]`, {
      types: COPY_DOCS.map((d) => d.type),
    });
    const notMoved = rows.filter((r) => {
      const t = COPY_INDEX.get(r.key);
      const doc = t && existing.find((d) => d._type === t.type);
      return !doc || (doc[t.name] as Localized | undefined)?.pl !== r.value?.pl;
    });
    if (notMoved.length || orphan.length) {
      console.error(`Przerywam: ${notMoved.length + orphan.length} tekstów nie ma (albo różni się) w dokumentach stron.`);
      console.error([...notMoved.map((r) => r.key), ...orphan].join(", "));
      process.exit(1);
    }
    const tx = client.transaction();
    for (const id of [...rows.map((r) => r._id), ...drafts]) tx.delete(id);
    await tx.commit();
    console.log(`Usunięto ${rows.length + drafts.length} starych dokumentów uiString.`);
    return;
  }

  if (orphan.length) {
    console.error("Przerywam: dopisz brakujące klucze do sanity/copyFields.ts.");
    process.exit(1);
  }

  const docs = COPY_DOCS.map((d) => {
    const doc: Record<string, unknown> = { _id: d.type, _type: d.type };
    for (const gr of d.groups)
      for (const fl of gr.fields) {
        const value = byKey.get(fl.key)?.value;
        if (value) doc[fieldName(fl.key)] = { _type: fl.long ? "localeText" : "localeString", ...value };
      }
    return doc;
  });
  for (const d of docs) console.log(`${String(d._id).padEnd(22)} pól: ${Object.keys(d).length - 2}`);

  if (!args.includes("--write")) {
    console.log("Podgląd. Zapis: dodaj -- --write");
    return;
  }
  const tx = client.transaction();
  for (const d of docs) tx.createOrReplace(d as { _id: string; _type: string });
  await tx.commit();
  console.log(`Zapisano ${docs.length} dokumentów stron.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
