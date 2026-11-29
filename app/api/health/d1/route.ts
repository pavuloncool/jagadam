import { env } from "cloudflare:workers";

// Test techniczny Etapu 0: POST zapisuje rekord, GET odczytuje ostatnie.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { note?: string };
  const note = (body.note ?? "ping").slice(0, 200);
  const row = await env.DB.prepare("INSERT INTO healthcheck (note) VALUES (?) RETURNING id, note, created_at")
    .bind(note)
    .first();
  return Response.json({ ok: true, row });
}

export async function GET() {
  const { results } = await env.DB.prepare(
    "SELECT id, note, created_at FROM healthcheck ORDER BY id DESC LIMIT 5",
  ).all();
  return Response.json({ ok: true, rows: results });
}
