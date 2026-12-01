#!/usr/bin/env node
// Liczba atrybutów w datasecie Sanity (limit 2000 na planie Free; po przekroczeniu Studio przestaje działać).
// Uruchom: npm run sanity:stats   (token: SANITY_API_READ_TOKEN lub SANITY_API_WRITE_TOKEN z env albo .dev.vars)
import { existsSync, readFileSync } from "node:fs";

const vars = existsSync(".dev.vars")
  ? Object.fromEntries(
      readFileSync(".dev.vars", "utf8")
        .split("\n")
        .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
    )
  : {};
const token =
  process.env.SANITY_API_WRITE_TOKEN ?? process.env.SANITY_API_READ_TOKEN ?? vars.SANITY_API_WRITE_TOKEN ?? vars.SANITY_API_READ_TOKEN;
if (!token) {
  console.error("Brak tokenu Sanity (SANITY_API_READ_TOKEN) w env ani w .dev.vars.");
  process.exit(1);
}
const dataset = process.argv[2] ?? "production";
const res = await fetch(`https://3awqtn6e.api.sanity.io/v1/data/stats/${dataset}`, { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) {
  console.error(`Sanity: HTTP ${res.status}`);
  process.exit(1);
}
const { fields, documents } = await res.json();
const { value, limit } = fields.count;
console.log(`Atrybuty: ${value} / ${limit} (${Math.round((value / limit) * 100)}%), dokumenty: ${documents.count.value}`);
if (value / limit >= 0.8) process.exitCode = 2;
