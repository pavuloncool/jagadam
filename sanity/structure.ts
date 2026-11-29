// Struktura Studio: teksty pogrupowane według stron (dokumenty pojedyncze), potem e-maile i reszta treści.
import type { StructureResolver } from "sanity/structure";
import { COPY_DOCS, COPY_TYPES } from "./copyFields";

const singleton = (S: Parameters<StructureResolver>[0], doc: (typeof COPY_DOCS)[number]) =>
  S.listItem()
    .id(doc.type)
    .title(doc.title)
    .child(S.document().schemaType(doc.type).documentId(doc.type).title(doc.title));

export const structure: StructureResolver = (S) =>
  S.list()
    .title("Treść")
    .items([
      S.listItem()
        .id("copy")
        .title("Teksty stron")
        .child(
          S.list()
            .title("Teksty stron")
            .items(COPY_DOCS.filter((d) => !d.admin).map((d) => singleton(S, d))),
        ),
      ...COPY_DOCS.filter((d) => d.admin).map((d) => singleton(S, d).title(`${d.title}: teksty`)),
      S.listItem()
        .id("emails")
        .title("E-maile")
        .child(
          S.list()
            .title("E-maile")
            .items([
              S.listItem()
                .id("emails-user")
                .title("Do kursanta")
                .child(S.documentList().title("E-maile do kursanta").filter('_type == "emailTemplate" && !string::startsWith(key, "admin.")')),
              S.listItem()
                .id("emails-admin")
                .title("Do admina")
                .child(S.documentList().title("E-maile do admina").filter('_type == "emailTemplate" && string::startsWith(key, "admin.")')),
            ]),
        ),
      S.divider(),
      S.documentTypeListItem("podcast").title("Podcasty"),
      S.documentTypeListItem("product").title("Produkty"),
      S.documentTypeListItem("legalDoc").title("Dokumenty prawne"),
      // Stare pojedyncze teksty: widoczne tylko do końca migracji (potem typ znika ze schematu).
      ...S.documentTypeListItems().filter((i) => i.getId() === "uiString"),
    ]);

/** Dokumenty pojedyncze: bez tworzenia nowych, usuwania i duplikowania. */
export const SINGLETON_TYPES = new Set(COPY_TYPES);
