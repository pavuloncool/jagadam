import "./globals.css";
import { isPreview } from "@/lib/preview";
import { getT } from "@/lib/sanity";
import PreviewEditing from "./_components/PreviewEditing";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const preview = await isPreview();
  const t = preview ? await getT() : undefined;
  return (
    <html lang="pl">
      <body>
        {children}
        {t && <PreviewEditing exitLabel={t("preview.exit")} />}
      </body>
    </html>
  );
}
