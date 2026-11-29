import { env } from "cloudflare:workers";
import { defineEnableDraftMode } from "next-sanity/draft-mode";
import { sanity } from "@/lib/sanity";

// Presentation Tool wywołuje tę trasę z jednorazowym sekretem; next-sanity sprawdza go tokenem
// Viewer i włącza draft mode (według instrukcji Sanity „Visual Editing with Next.js App Router”).
export const { GET } = defineEnableDraftMode({
  client: sanity.withConfig({ token: env.SANITY_API_READ_TOKEN }),
});
