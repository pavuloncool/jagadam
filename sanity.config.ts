import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { languageFilter } from "@sanity/language-filter";
import { schemaTypes } from "./sanity/schemaTypes";
import { LOCALES } from "./sanity/schemaTypes/locale";
import { dataset, projectId } from "./sanity/env";

// Typy dokumentów z przełącznikiem języka. Lista musi być jawna: w @sanity/language-filter 5.0.25
// brak `documentTypes` włącza przycisk, ale formularz traktuje go jak pustą listę i niczego nie filtruje.
const documentTypes = schemaTypes.filter((t) => t.type === "document").map((t) => t.name);

export default defineConfig({
  name: "default",
  title: "Jagadam",
  basePath: "/studio",
  projectId,
  dataset,
  plugins: [
    structureTool(),
    // Przełącznik języka w Studio: polski zawsze widoczny, ukraiński włączany na żądanie.
    // Działa na polach typów, których nazwa zaczyna się od "locale" (localeString, localeText, localeBlocks).
    languageFilter({
      supportedLanguages: LOCALES.map(({ id, title }) => ({ id, title })),
      defaultLanguages: ["pl"],
      documentTypes,
    }),
  ],
  schema: { types: schemaTypes },
});
