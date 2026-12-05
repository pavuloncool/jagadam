import audit from "@/docs/audyt-ui.json?raw";
import { isAuditMode } from "@/lib/auditMode";

/** Plik audytu (docs/audyt-ui.json, z docs/AUDYT-UI.md): tylko w trybie audytu. */
export async function GET() {
  if (!(await isAuditMode())) return new Response("Not found", { status: 404 });
  return new Response(audit, {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
