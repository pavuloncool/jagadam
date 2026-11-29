import { defineField, defineType } from "sanity";

// Każdy tekst ma pola pl i uk. Na start wypełniamy tylko pl.
export const LOCALES = [
  { id: "pl", title: "Polski", isDefault: true },
  { id: "uk", title: "Українська" },
] as const;

export const localeString = defineType({
  name: "localeString",
  title: "Tekst (wielojęzyczny)",
  type: "object",
  fields: LOCALES.map((l) =>
    defineField({
      name: l.id,
      title: l.title,
      type: "string",
      validation: "isDefault" in l ? (r) => r.required() : undefined,
    }),
  ),
});

export const localeText = defineType({
  name: "localeText",
  title: "Dłuższy tekst (wielojęzyczny)",
  type: "object",
  fields: LOCALES.map((l) =>
    defineField({
      name: l.id,
      title: l.title,
      type: "text",
      rows: 4,
      validation: "isDefault" in l ? (r) => r.required() : undefined,
    }),
  ),
});

export const localeBlocks = defineType({
  name: "localeBlocks",
  title: "Treść sformatowana (wielojęzyczna)",
  type: "object",
  fields: LOCALES.map((l) =>
    defineField({
      name: l.id,
      title: l.title,
      type: "array",
      of: [{ type: "block" }],
    }),
  ),
});
