import { env } from "cloudflare:workers";

const KEY = "healthcheck/ping.txt";

// Test techniczny Etapu 0: POST zapisuje obiekt w R2, GET go odczytuje.
export async function POST() {
  const value = `ping ${new Date().toISOString()}`;
  await env.AUDIO.put(KEY, value, { httpMetadata: { contentType: "text/plain" } });
  return Response.json({ ok: true, key: KEY, value });
}

export async function GET() {
  const obj = await env.AUDIO.get(KEY);
  return Response.json({ ok: true, key: KEY, value: obj ? await obj.text() : null });
}
