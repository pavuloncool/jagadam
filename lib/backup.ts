/**
 * Cotygodniowy eksport D1 → R2 (bucket `jagadam-backups`, klucz `d1/RRRR-MM-DD.sql`).
 * Plik to zwykły zrzut SQL: schemat + INSERT-y. Odtworzenie do pustej bazy:
 *   npx wrangler d1 execute <baza> --remote --file d1-RRRR-MM-DD.sql
 * D1 Time Travel daje dodatkowo 7 dni przywracania punktowego.
 */

const KEEP_DAYS = 84; // 12 tygodni
const PAGE = 500;

function sqlValue(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "boolean") return v ? "1" : "0";
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
    const bytes = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    return `X'${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}'`;
  }
  if (Array.isArray(v)) return sqlValue(new Uint8Array(v as number[]));
  return `'${String(v).replaceAll("'", "''")}'`;
}

const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;

export async function dumpD1(db: D1Database): Promise<{ sql: string; tables: number; rows: number }> {
  const objects = await db
    .prepare(
      `SELECT type, name, sql FROM sqlite_master
       WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'
       ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, name`,
    )
    .all<{ type: string; name: string; sql: string }>();

  const out: string[] = [
    `-- Jagadam: eksport D1 ${new Date().toISOString()}`,
    "PRAGMA defer_foreign_keys = true;",
  ];
  const tables = objects.results.filter((o) => o.type === "table");
  for (const o of objects.results) out.push(`${o.sql};`);

  let rows = 0;
  for (const t of tables) {
    for (let offset = 0; ; offset += PAGE) {
      const page = await db.prepare(`SELECT * FROM ${ident(t.name)} LIMIT ? OFFSET ?`).bind(PAGE, offset).raw<unknown[]>({ columnNames: true });
      const [columns, ...data] = page as [string[], ...unknown[][]];
      if (!columns || data.length === 0) break;
      const cols = columns.map(ident).join(", ");
      for (const r of data) out.push(`INSERT INTO ${ident(t.name)} (${cols}) VALUES (${r.map(sqlValue).join(", ")});`);
      rows += data.length;
      if (data.length < PAGE) break;
    }
  }
  return { sql: out.join("\n") + "\n", tables: tables.length, rows };
}

export async function exportD1ToR2(env: Env, now = new Date()) {
  const { sql, tables, rows } = await dumpD1(env.DB);
  const key = `d1/${now.toISOString().slice(0, 10)}.sql`;
  await env.BACKUPS.put(key, sql, { httpMetadata: { contentType: "application/sql; charset=utf-8" } });

  const cutoff = now.getTime() - KEEP_DAYS * 86_400_000;
  const old: string[] = [];
  let cursor: string | undefined;
  do {
    const list = await env.BACKUPS.list({ prefix: "d1/", cursor });
    for (const o of list.objects) if (o.uploaded.getTime() < cutoff) old.push(o.key);
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  if (old.length) await env.BACKUPS.delete(old);

  return { key, tables, rows, bytes: sql.length, deletedOld: old.length };
}
