// Sprawdza, czy każdy klucz tekstu użyty w kodzie (app/, lib/) ma pole w sanity/copyFields.ts.
// Uruchom: node scripts/copy-check.ts   (Node 22+: typy usuwane w locie)
// Klucze składane dynamicznie, np. t(`admin.status.${s}`), sprawdzamy po prefiksie: musi istnieć
// co najmniej jedno pole z tym prefiksem.
import fs from "node:fs";
import path from "node:path";
import { COPY_INDEX } from "../sanity/copyFields.ts";

const prefixes = new Set([...COPY_INDEX.keys()].map((k) => k.split(".")[0]));
const files: string[] = [];
const walk = (d: string) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
  }
};
walk("app");
walk("lib");

// Klucze szablonów e-maili (osobne dokumenty emailTemplate) pomijamy.
const sources = new Map(files.map((f) => [f, fs.readFileSync(f, "utf8")]));
// Pierwszy argument wywołań wysyłki (także z warunkiem: a ? "x" : "y"); notifyStudent/notifyAdmin z lib/bookings.ts.
const emailKeys = new Set(
  [...sources.values()].flatMap((src) =>
    [...src.matchAll(/(?:sendTemplateEmail|getEmailTemplate|notifyStudent|notifyAdmin)\(\s*([^,]+),/g)].flatMap((m) =>
      [...m[1].matchAll(/["'`]([a-zA-Z0-9_.]+)["'`]/g)].map((x) => x[1]),
    ),
  ),
);

const missing: string[] = [];
const used = new Set<string>();
for (const [file, src] of sources) {
  // Pełne klucze w cudzysłowach, także w parametrach ?error=… i ok=…
  for (const m of src.matchAll(/["'`=]([a-z]+(?:\.[a-zA-Z0-9_]+)+)(?=["'`&])/g)) {
    const key = m[1];
    if (emailKeys.has(key) || !prefixes.has(key.split(".")[0]) || /\.(ts|tsx|js|css|json|online|io|com|dev)$/.test(key)) continue;
    used.add(key);
    if (!COPY_INDEX.has(key)) missing.push(`${file}: ${key}`);
  }
  // Prefiksy dynamiczne: `admin.status.${x}`
  for (const m of src.matchAll(/[`]([a-z]+(?:\.[a-zA-Z0-9_]+)*\.)\$\{/g)) {
    const prefix = m[1];
    if (!prefixes.has(prefix.split(".")[0])) continue;
    if (![...COPY_INDEX.keys()].some((k) => k.startsWith(prefix))) missing.push(`${file}: ${prefix}*`);
  }
}

if (missing.length) {
  console.error(`Brak w sanity/copyFields.ts (${missing.length}):\n${missing.join("\n")}`);
  process.exit(1);
}
console.log(`OK: ${used.size} kluczy w kodzie, ${COPY_INDEX.size} pól w copyFields.ts.`);
