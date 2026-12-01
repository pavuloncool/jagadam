#!/usr/bin/env node
// Zamienia plik z treściami (scripts/copy-00xx.json, klucze jak w kodzie) na łatki Sanity
// { docId: { pole: wartość } } (dla tekstów stron: dokument copyX-pl, pole = zwykły string) – do wgrania przez Sanity MCP (patch_documents) albo API.
// Użycie: node scripts/copy-apply.mjs scripts/copy-0013.json
import { readFileSync } from "node:fs";
import { COPY_DOCS, copyDocId, fieldName } from "../sanity/copyFields.ts";

const src = JSON.parse(readFileSync(process.argv[2], "utf8"));
const known = new Map(COPY_DOCS.flatMap((d) => d.groups.flatMap((g) => g.fields.map((f) => [f.key, d.type]))));
const out = {};
for (const [doc, fields] of Object.entries(src.copy ?? {})) {
  for (const [key, pl] of Object.entries(fields)) {
    if (known.get(key) !== doc) throw new Error(`${key}: pole nie należy do ${doc} (copyFields.ts: ${known.get(key)})`);
    (out[copyDocId(doc, "pl")] ??= {})[fieldName(key)] = pl;
  }
}
for (const [doc, v] of Object.entries(src.email ?? {})) {
  out[doc] = {
    ...(v.key ? { key: v.key } : {}),
    ...(v.subject ? { subject: { _type: "localeString", pl: v.subject } } : {}),
    ...(v.body ? { body: { _type: "localeText", pl: v.body } } : {}),
  };
}
for (const [doc, v] of Object.entries(src.product ?? {})) {
  out[doc] = {
    ...(v.key ? { key: v.key } : {}),
    ...(v.name ? { name: { _type: "localeString", pl: v.name } } : {}),
    ...(v.description ? { description: { _type: "localeText", pl: v.description } } : {}),
  };
}
console.log(JSON.stringify(out, null, 1));
