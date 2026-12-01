import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { presentationTool } from "sanity/presentation";
import { languageFilter } from "@sanity/language-filter";
import { schemaTypes } from "./sanity/schemaTypes";
import { LOCALES } from "./sanity/schemaTypes/locale";
import { dataset, projectId } from "./sanity/env";
import { SINGLETON_TYPES, copyTemplateId, structure } from "./sanity/structure";
import { COPY_DOCS, COPY_LANGUAGES } from "./sanity/copyFields";
import { PREVIEW_ORIGIN, resolve } from "./sanity/presentation";

// Typy dokumentów z przełącznikiem języka. Lista musi być jawna: w @sanity/language-filter 5.0.25
// brak `documentTypes` włącza przycisk, ale formularz traktuje go jak pustą listę i niczego nie filtruje.
// Teksty stron mają osobny dokument na język (bez pól locale*), więc przełącznik ich nie dotyczy.
const documentTypes = schemaTypes
  .filter((t) => t.type === "document" && !SINGLETON_TYPES.has(t.name))
  .map((t) => t.name);

const COPY_TEMPLATE_IDS = new Set(COPY_DOCS.flatMap((d) => COPY_LANGUAGES.map((l) => copyTemplateId(d.type, l.id))));

export default defineConfig({
  name: "default",
  title: "Jagadam",
  projectId,
  dataset,
  plugins: [
    structureTool({ structure }),
    // Podgląd stron z klikalnymi tekstami. Aplikacja włącza draft mode w /api/draft-mode/enable.
    presentationTool({
      title: "Podgląd",
      resolve,
      previewUrl: { initial: PREVIEW_ORIGIN, previewMode: { enable: "/api/draft-mode/enable" } },
    }),
    // Przełącznik języka w Studio: polski zawsze widoczny, ukraiński włączany na żądanie.
    // Działa na polach typów, których nazwa zaczyna się od "locale" (localeString, localeText, localeBlocks).
    languageFilter({
      supportedLanguages: LOCALES.map(({ id, title }) => ({ id, title })),
      defaultLanguages: ["pl"],
      documentTypes,
    }),
  ],
  schema: {
    types: schemaTypes,
    // Szablony dokumentów tekstów per język (copyAdmin-pl…): ustawiają pole `language`.
    templates: (prev) => [
      ...prev,
      ...COPY_DOCS.flatMap((d) =>
        COPY_LANGUAGES.map((l) => ({
          id: copyTemplateId(d.type, l.id),
          title: `${d.title} (${l.id})`,
          schemaType: d.type,
          value: { language: l.id },
        })),
      ),
    ],
  },
  // Teksty stron to dokumenty pojedyncze: bez tworzenia drugiego egzemplarza, usuwania i duplikowania.
  document: {
    newDocumentOptions: (prev) =>
      prev.filter((o) => !SINGLETON_TYPES.has(o.templateId) && !COPY_TEMPLATE_IDS.has(o.templateId)),
    actions: (prev, { schemaType }) =>
      SINGLETON_TYPES.has(schemaType) ? prev.filter((a) => !["delete", "duplicate", "unpublish"].includes(a.action ?? "")) : prev,
  },
});
