// Typy dokumentów „Teksty stron” generowane z sanity/copyFields.ts: jeden dokument na URL i język
// (_id copyAdmin-pl, copyAdmin-uk…), zakładka (group) = sekcja strony, pole = jeden tekst (zwykły string).
// Płaskie stringi zamiast obiektów {pl, uk}: każde pole to jeden atrybut w Sanity, niezależnie od liczby języków.
import { defineField, defineType } from "sanity";
import { COPY_DEFAULT_LANGUAGE, COPY_DOCS, COPY_LANGUAGES, fieldName } from "../copyFields";

export const copyTypes = COPY_DOCS.map((doc) =>
  defineType({
    name: doc.type,
    title: doc.title,
    type: "document",
    groups: doc.groups.map((gr, i) => ({ name: gr.name, title: gr.title, default: i === 0 })),
    fields: [
      defineField({
        name: "language",
        title: "Język",
        type: "string",
        readOnly: true,
        hidden: true,
        options: { list: COPY_LANGUAGES.map((l) => ({ value: l.id, title: l.title })) },
      }),
      ...doc.groups.flatMap((gr) =>
        gr.fields.map((fl) =>
          defineField({
            name: fieldName(fl.key),
            title: fl.title,
            description: `Klucz: ${fl.key}. Słowa w {nawiasach} wstawia system, nie tłumacz ich.`,
            type: fl.long ? "text" : "string",
            ...(fl.long ? { rows: 4 } : {}),
            group: gr.name,
            // Polski jest wymagany; w innych językach puste pole = tekst polski na stronie.
            validation: (r) =>
              r.custom((value, ctx) =>
                (ctx.document?.language ?? COPY_DEFAULT_LANGUAGE) === COPY_DEFAULT_LANGUAGE && !value ? "Wymagane" : true,
              ),
          }),
        ),
      ),
    ],
    preview: {
      select: { language: "language" },
      prepare: ({ language }) => ({ title: `${doc.title} (${language ?? "?"})`, subtitle: doc.route }),
    },
  }),
);
