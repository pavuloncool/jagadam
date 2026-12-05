import "./globals.css";
import { env } from "cloudflare:workers";
import { draftMode } from "next/headers";
import { VisualEditing } from "next-sanity/visual-editing";
import { getT } from "@/lib/sanity";
import { isAuditMode } from "@/lib/auditMode";
import DisableDraftMode from "./_components/DisableDraftMode";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const preview = (await draftMode()).isEnabled;
  const t = preview ? await getT() : undefined;
  // Nakładka audytu UI (tools/audit-overlay): tylko z podpisanym ciasteczkiem trybu audytu (lib/auditMode.ts).
  const audit = await isAuditMode();
  // Cloudflare Web Analytics (bez cookies); token beacona jest publiczny, ustawiany w wrangler.jsonc.
  const analyticsToken: string = env.CF_ANALYTICS_TOKEN;
  return (
    <html lang="pl">
      <body>
        {children}
        {analyticsToken && !preview && (
          <script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: analyticsToken })}
          />
        )}
        {audit && (
          <script
            defer
            src="/api/audit/overlay"
            data-audit-src="/api/audit/audit"
            data-off-url="/api/audit/mode?off=1&next=%2F"
          />
        )}
        {t && (
          <>
            <VisualEditing />
            <DisableDraftMode label={t("preview.exit")} />
          </>
        )}
      </body>
    </html>
  );
}
