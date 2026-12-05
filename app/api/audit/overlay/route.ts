import overlay from "@/tools/audit-overlay/overlay.js?raw";
import { isAuditMode } from "@/lib/auditMode";

/** Skrypt nakładki audytu: tylko z ważnym ciasteczkiem trybu audytu, inaczej 404. */
export async function GET() {
  if (!(await isAuditMode())) return new Response("Not found", { status: 404 });
  return new Response(overlay, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
  });
}
