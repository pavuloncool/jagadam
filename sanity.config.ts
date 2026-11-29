import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { languageFilter } from "@sanity/language-filter";
import { schemaTypes } from "./sanity/schemaTypes";
import { LOCALES } from "./sanity/schemaTypes/locale";
import { dataset, projectId } from "./sanity/env";
import { SINGLETON_TYPES, structure } from "./sanity/structure";

// Typy dokumentów z przełącznikiem języka. Lista musi być jawna: w @sanity/language-filter 5.0.25
// brak `documentTypes` włącza przycisk, ale formularz traktuje go jak pustą listę i niczego nie filtruje.
const documentTypes = schemaTypes.filter((t) => t.type === "document").map((t) => t.name);

export default defineConfig({
  name: "default",
  title: "Jagadam",
  projectId,
  dataset,
  plugins: [
    structureTool({ structure }),
    // Przełącznik języka w Studio: polski zawsze widoczny, ukraiński włączany na żądanie.
    // Działa na polach typów, których nazwa zaczyna się od "locale" (localeString, localeText, localeBlocks).
    languageFilter({
      supportedLanguages: LOCALES.map(({ id, title }) => ({ id, title })),
      defaultLanguages: ["pl"],
      documentTypes,
    }),
  ],
  schema: { types: schemaTypes },
  // Teksty stron to dokumenty pojedyncze: bez tworzenia drugiego egzemplarza, usuwania i duplikowania.
  document: {
    newDocumentOptions: (prev) => prev.filter((o) => !SINGLETON_TYPES.has(o.templateId)),
    actions: (prev, { schemaType }) =>
      SINGLETON_TYPES.has(schemaType) ? prev.filter((a) => !["delete", "duplicate", "unpublish"].includes(a.action ?? "")) : prev,
  },
});
