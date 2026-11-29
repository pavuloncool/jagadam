// Typy dokumentów „Teksty stron” generowane z sanity/copyFields.ts: jeden dokument na URL,
// zakładka (group) = sekcja strony, pole = jeden tekst (pl/uk).
import { defineField, defineType } from "sanity";
import { COPY_DOCS, fieldName } from "../copyFields";

export const copyTypes = COPY_DOCS.map((doc) =>
  defineType({
    name: doc.type,
    title: doc.title,
    type: "document",
    groups: doc.groups.map((gr, i) => ({ name: gr.name, title: gr.title, default: i === 0 })),
    fields: doc.groups.flatMap((gr) =>
      gr.fields.map((fl) =>
        defineField({
          name: fieldName(fl.key),
          title: fl.title,
          description: `Klucz: ${fl.key}. Słowa w {nawiasach} wstawia system, nie tłumacz ich.`,
          type: fl.long ? "localeText" : "localeString",
          group: gr.name,
          validation: (r) => r.required(),
        }),
      ),
    ),
    preview: { prepare: () => ({ title: doc.title, subtitle: doc.route }) },
  }),
);
