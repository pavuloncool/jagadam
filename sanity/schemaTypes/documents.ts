import { defineArrayMember, defineField, defineType } from "sanity";

const keyField = defineField({
  name: "key",
  title: "Klucz",
  type: "string",
  description: "Identyfikator używany w kodzie, np. home.title. Nie zmieniaj po wdrożeniu.",
  validation: (r) => r.required().regex(/^[a-z0-9]+(\.[a-zA-Z0-9_-]+)+$/, { name: "klucz z kropkami" }),
});

export const uiString = defineType({
  name: "uiString",
  title: "Tekst interfejsu",
  type: "document",
  fields: [
    keyField,
    defineField({ name: "value", title: "Treść", type: "localeText", validation: (r) => r.required() }),
  ],
  preview: { select: { title: "key", subtitle: "value.pl" } },
});

export const emailTemplate = defineType({
  name: "emailTemplate",
  title: "Szablon e-maila",
  type: "document",
  fields: [
    keyField,
    defineField({ name: "subject", title: "Temat", type: "localeString", validation: (r) => r.required() }),
    defineField({
      name: "body",
      title: "Treść",
      type: "localeText",
      description: "Zmienne w nawiasach klamrowych, np. {name}, {url}.",
      validation: (r) => r.required(),
    }),
  ],
  preview: { select: { title: "key", subtitle: "subject.pl" } },
});

export const legalDoc = defineType({
  name: "legalDoc",
  title: "Dokument prawny",
  type: "document",
  fields: [
    defineField({
      name: "kind",
      title: "Rodzaj",
      type: "string",
      options: {
        list: [
          { title: "Regulamin", value: "terms" },
          { title: "Polityka prywatności", value: "privacy" },
        ],
        layout: "radio",
      },
      validation: (r) => r.required(),
    }),
    defineField({
      name: "version",
      title: "Wersja",
      type: "string",
      description: "Np. 2026-12-01. Każda zmiana treści = nowy dokument z nową wersją; starych nie edytuj.",
      validation: (r) => r.required(),
    }),
    defineField({ name: "effectiveFrom", title: "Obowiązuje od", type: "date", validation: (r) => r.required() }),
    defineField({ name: "title", title: "Tytuł", type: "localeString", validation: (r) => r.required() }),
    defineField({ name: "body", title: "Treść", type: "localeBlocks" }),
  ],
  orderings: [{ title: "Najnowsze", name: "effectiveDesc", by: [{ field: "effectiveFrom", direction: "desc" }] }],
  preview: { select: { title: "title.pl", subtitle: "version" } },
});

export const podcast = defineType({
  name: "podcast",
  title: "Podcast",
  type: "document",
  fields: [
    defineField({ name: "title", title: "Tytuł", type: "localeString", validation: (r) => r.required() }),
    defineField({
      name: "slug",
      title: "Slug",
      type: "slug",
      options: { source: "title.pl" },
      validation: (r) => r.required(),
    }),
    defineField({
      name: "level",
      title: "Poziom",
      type: "string",
      options: { list: ["A2", "B1", "B2", "C1"] },
      validation: (r) => r.required(),
    }),
    defineField({ name: "topic", title: "Temat", type: "localeString" }),
    defineField({ name: "description", title: "Opis", type: "localeText" }),
    defineField({
      name: "chapters",
      title: "Spis treści",
      type: "array",
      of: [
        defineArrayMember({
          type: "object",
          name: "chapter",
          fields: [
            defineField({ name: "title", title: "Tytuł", type: "localeString", validation: (r) => r.required() }),
            defineField({
              name: "startSec",
              title: "Początek (sekundy)",
              type: "number",
              validation: (r) => r.required().min(0),
            }),
          ],
          preview: { select: { title: "title.pl", subtitle: "startSec" } },
        }),
      ],
    }),
    defineField({
      name: "audioKey",
      title: "Klucz pliku audio w R2",
      type: "string",
      description: "Ustawiany przez panel admina przy uploadzie.",
      readOnly: true,
    }),
    defineField({ name: "isDemo", title: "Darmowe demo", type: "boolean", initialValue: false }),
    defineField({
      name: "isPrivate",
      title: "Na zamówienie (ukryty w katalogu)",
      type: "boolean",
      initialValue: false,
      description: "Podcast przygotowany dla jednej osoby (oferta indywidualna). Nie ma go w katalogu ani w sprzedaży.",
    }),
  ],
  preview: { select: { title: "title.pl", subtitle: "level" } },
});

export const product = defineType({
  name: "product",
  title: "Produkt",
  type: "document",
  fields: [
    defineField({
      name: "key",
      title: "Klucz",
      type: "string",
      description: "Produkt w kodzie. Ceny są w Stripe, tu tylko nazwa i opis.",
      options: {
        list: [
          { title: "Podcast z biblioteki", value: "podcast" },
          { title: "Podcast + lekcja", value: "podcast_lesson" },
          { title: "Pakiet 4 lekcji", value: "lesson_package" },
          { title: "Kontynuacja pakietu", value: "package_continuation" },
          { title: "Podcasty i lekcje specjalnie dla Ciebie", value: "custom_offer" },
        ],
      },
      validation: (r) => r.required(),
    }),
    defineField({ name: "name", title: "Nazwa", type: "localeString", validation: (r) => r.required() }),
    defineField({ name: "description", title: "Opis", type: "localeText" }),
  ],
  preview: { select: { title: "name.pl", subtitle: "key" } },
});
