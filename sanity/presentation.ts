// Presentation Tool: które adresy aplikacji pokazać przy danym dokumencie „Teksty stron”.
import { defineLocations, type PresentationPluginOptions } from "sanity/presentation";
import { COPY_DOCS } from "./copyFields";

/** Aplikacja w podglądzie: lokalne Studio → lokalny serwer, hostowane Studio → produkcja. */
export const PREVIEW_ORIGIN =
  typeof window !== "undefined" && window.location.hostname === "localhost"
    ? "http://localhost:3000"
    : "https://jagadam.pavulon-cool.workers.dev";

// Przykładowe adresy dla tras z parametrem i dokumentów używanych pod wieloma URL-ami.
const EXAMPLES: Record<string, { title: string; href: string }[]> = {
  copyPodcast: [{ title: "Podcast demo", href: "/podcast/podcast-demo-small-talk" }],
  copyPurchase: [
    { title: "Zakup: podcast", href: "/zakup/podcast" },
    { title: "Zakup: podcast + lekcja", href: "/zakup/podcast_lesson" },
    { title: "Zakup: pakiet", href: "/zakup/lesson_package" },
  ],
  copyOffer: [],
  copyCommon: [
    { title: "Strona główna", href: "/" },
    { title: "Podcast demo (player)", href: "/podcast/podcast-demo-small-talk" },
  ],
  copyAdmin: [
    { title: "/admin", href: "/admin" },
    { title: "/admin/podcasty", href: "/admin/podcasty" },
    { title: "/admin/uzytkownicy", href: "/admin/uzytkownicy" },
    { title: "/admin/kalendarz", href: "/admin/kalendarz" },
    { title: "/admin/polecenia", href: "/admin/polecenia" },
    { title: "/admin/zapytania", href: "/admin/zapytania" },
  ],
};

export const resolve: PresentationPluginOptions["resolve"] = {
  locations: Object.fromEntries(
    COPY_DOCS.map((doc) => [
      doc.type,
      defineLocations({
        message: doc.type === "copyOffer" ? "Strona oferty ma unikalny link /oferta/<token> z panelu admina." : undefined,
        locations: EXAMPLES[doc.type] ?? [{ title: doc.title, href: doc.route }],
      }),
    ]),
  ),
};
