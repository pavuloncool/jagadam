import { env } from "cloudflare:workers";
import { draftMode } from "next/headers";
import { redirect } from "next/navigation";
import { validatePreviewUrl } from "@sanity/preview-url-secret";
import { sanity } from "@/lib/sanity";

/**
 * Presentation Tool w Studio wywołuje tę trasę z jednorazowym sekretem. Sprawdzamy go w Sanity
 * (token Viewer) i dopiero wtedy włączamy draft mode: szkice tekstów i nakładki do edycji.
 */
export async function GET(request: Request) {
  if (!env.SANITY_API_READ_TOKEN) return new Response("Brak SANITY_API_READ_TOKEN", { status: 500 });
  const client = sanity.withConfig({ token: env.SANITY_API_READ_TOKEN, useCdn: false });
  const { isValid, redirectTo = "/" } = await validatePreviewUrl(client, request.url);
  if (!isValid) return new Response("Nieprawidłowy sekret podglądu", { status: 401 });
  (await draftMode()).enable();
  redirect(redirectTo.startsWith("/") ? redirectTo : "/");
}
