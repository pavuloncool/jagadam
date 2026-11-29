import "./globals.css";
import { draftMode } from "next/headers";
import { VisualEditing } from "next-sanity/visual-editing";
import { getT } from "@/lib/sanity";
import DisableDraftMode from "./_components/DisableDraftMode";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const preview = (await draftMode()).isEnabled;
  const t = preview ? await getT() : undefined;
  return (
    <html lang="pl">
      <body>
        {children}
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
