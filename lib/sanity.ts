import { env } from "cloudflare:workers";
import { createClient } from "next-sanity";
import { apiVersion, dataset, projectId, studioUrl } from "@/sanity/env";
import { isPreview } from "@/lib/preview";
import { auditMarkersEnabled, withAuditMarker } from "@/lib/auditMode";
import { COPY_INDEX, COPY_LANGUAGES, COPY_TYPES } from "@/sanity/copyFields";

export type Locale = "pl" | "uk" | "en";
export const DEFAULT_LOCALE: Locale = "pl";

type Localized<T = string> = Partial<Record<Locale, T>>;

/** Klient przez CDN: szybki, ale z kilkudziesięciosekundowym opóźnieniem po publikacji. */
export const sanity = createClient({ projectId, dataset, apiVersion, useCdn: true, perspective: "published" });
/** Klient bez CDN: tam, gdzie liczy się aktualność (np. wersje regulaminu przy rejestracji). */
const sanityFresh = sanity.withConfig({ useCdn: false });
/**
 * Bez pamięci fetch frameworka (vinext/Next data cache): inaczej odpowiedzi Sanity potrafią
 * zostać w niej na stałe. Świeżość zapewnia CDN Sanity i nasza krótka pamięć tekstów.
 */
const NO_STORE = { cache: "no-store" } as const;

export function pick<T>(value: Localized<T> | undefined, locale: Locale = DEFAULT_LOCALE): T | undefined {
  return value?.[locale] ?? value?.pl;
}

export function interpolate(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

// --- Teksty interfejsu ---------------------------------------------------------------

const STRINGS_TTL_MS = 60_000;
let stringsCache: { at: number; rows: Map<string, Localized> } | undefined;

const LANGS = new Set<string>(COPY_LANGUAGES.map((l) => l.id));

/**
 * Teksty stron → klucz → {pl, uk, en}. Dokument na język (copyAdmin-pl: `language` + pola-stringi).
 * Czyta też stary format (jeden dokument copyAdmin, pole = {pl, uk}) na czas migracji;
 * wartości z nowego formatu mają pierwszeństwo.
 */
function flatten(docs: Record<string, unknown>[]) {
  const map = new Map<string, Localized>();
  for (const [key, { type, name }] of COPY_INDEX) {
    const entry: Localized = {};
    for (const d of docs) {
      if (d._type !== type) continue;
      const value = d[name];
      if (typeof value === "string") {
        if (value && typeof d.language === "string" && LANGS.has(d.language)) entry[d.language as Locale] = value;
      } else if (value && typeof value === "object") {
        for (const [lang, text] of Object.entries(value as Record<string, unknown>)) {
          if (LANGS.has(lang) && typeof text === "string" && text) entry[lang as Locale] ??= text;
        }
      }
    }
    if (Object.keys(entry).length) map.set(key, entry);
  }
  return map;
}

// Teksty stron: jeden dokument na URL (sanity/copyFields.ts), pole = jeden klucz.
const COPY_QUERY = `*[_type in $types]`;

async function loadStrings(preview: boolean) {
  if (preview && env.SANITY_API_READ_TOKEN) {
    // Podgląd w Presentation Tool: szkice, bez pamięci, z niewidocznymi znacznikami (stega),
    // po których nakładki wiedzą, które pole w Studio otworzyć.
    const docs = await sanity
      .withConfig({
        useCdn: false,
        token: env.SANITY_API_READ_TOKEN,
        perspective: "drafts",
        stega: { enabled: true, studioUrl },
      })
      .fetch<Record<string, unknown>[]>(COPY_QUERY, { types: COPY_TYPES }, NO_STORE);
    return flatten(docs);
  }
  if (stringsCache && Date.now() - stringsCache.at < STRINGS_TTL_MS) return stringsCache.rows;
  const docs = await sanity.fetch<Record<string, unknown>[]>(COPY_QUERY, { types: COPY_TYPES }, NO_STORE);
  stringsCache = { at: Date.now(), rows: flatten(docs) };
  return stringsCache.rows;
}

export type T = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Zwraca funkcję t(key, vars). Brakujący klucz zwraca sam klucz, żeby było go widać na stronie.
 * W trybie podglądu (draft mode) teksty pochodzą ze szkiców. Trasy API, których teksty trafiają
 * poza stronę (Stripe, e-maile), przekazują `preview: false`.
 */
export async function getT(locale: Locale = DEFAULT_LOCALE, { preview }: { preview?: boolean } = {}): Promise<T> {
  const rows = await loadStrings(preview ?? (await isPreview()));
  const t: T = (key, vars) => interpolate(pick(rows.get(key), locale) ?? key, vars);
  // Tryb audytu UI (lib/auditMode.ts): niewidoczny znacznik klucza dla nakładki; tylko przy renderowaniu strony.
  if (preview !== false && (await auditMarkersEnabled())) return (key, vars) => withAuditMarker(t(key, vars), key);
  return t;
}

/** Słownik wybranych kluczy do przekazania komponentom klienckim. */
export async function getStrings<K extends string>(keys: readonly K[], locale: Locale = DEFAULT_LOCALE) {
  const t = await getT(locale);
  return Object.fromEntries(keys.map((k) => [k, t(k)])) as Record<K, string>;
}

// --- Dokumenty prawne ----------------------------------------------------------------

export type LegalKind = "terms" | "privacy";
export type LegalDoc = {
  _id: string;
  kind: LegalKind;
  version: string;
  effectiveFrom: string;
  title?: Localized;
  body?: Localized<unknown[]>;
};

const LEGAL_QUERY = `*[_type == "legalDoc" && kind == $kind && effectiveFrom <= $today]
  | order(effectiveFrom desc, _updatedAt desc)[0]{_id, kind, version, effectiveFrom, title, body}`;

function today() {
  return new Date().toISOString().slice(0, 10);
}

/** Aktualnie obowiązująca wersja dokumentu (najnowsza z datą wejścia w życie ≤ dziś). */
export async function getCurrentLegal(kind: LegalKind, { fresh = false } = {}) {
  const client = fresh ? sanityFresh : sanity;
  return client.fetch<LegalDoc | null>(LEGAL_QUERY, { kind, today: today() }, NO_STORE);
}

// --- Podcasty ------------------------------------------------------------------------

export type Podcast = {
  _id: string;
  title?: Localized;
  slug?: { current?: string };
  level?: string;
  topic?: Localized;
  description?: Localized;
  chapters?: { _key: string; title?: Localized; startSec: number }[];
  audioKey?: string;
  isDemo?: boolean;
  /** Podcast na zamówienie (Flow 5): ukryty w katalogu, nadawany tylko z oferty indywidualnej. */
  isPrivate?: boolean;
};

const PODCAST_FIELDS = `_id, title, slug, level, topic, description, chapters[]{_key, title, startSec}, audioKey, isDemo, isPrivate`;

export function getPodcast(id: string, { fresh = false } = {}) {
  return (fresh ? sanityFresh : sanity).fetch<Podcast | null>(
    `*[_type == "podcast" && _id == $id][0]{${PODCAST_FIELDS}}`,
    { id },
    NO_STORE,
  );
}

/** Wszystkie opublikowane podcasty (panel admina; bez CDN, żeby nowe były widoczne od razu). */
export function getAllPodcasts() {
  return sanityFresh.fetch<Podcast[]>(`*[_type == "podcast"] | order(_createdAt desc){${PODCAST_FIELDS}}`, {}, NO_STORE);
}

/** Czy inny podcast używa tego samego pliku audio. */
export async function isAudioKeyShared(audioKey: string, exceptId: string) {
  return sanityFresh.fetch<boolean>(`count(*[_type == "podcast" && audioKey == $audioKey && _id != $exceptId]) > 0`, {
    audioKey,
    exceptId,
  }, NO_STORE);
}

export function getPodcasts(ids: string[]) {
  if (ids.length === 0) return Promise.resolve([] as Podcast[]);
  return sanity.fetch<Podcast[]>(`*[_type == "podcast" && _id in $ids]{${PODCAST_FIELDS}}`, { ids }, NO_STORE);
}

export function getDemoPodcasts() {
  return sanity.fetch<Podcast[]>(`*[_type == "podcast" && isDemo == true] | order(_createdAt asc){${PODCAST_FIELDS}}`, {}, NO_STORE);
}

// --- Produkty (nazwy i opisy; ceny w Stripe) ---------------------------------------

export type ProductDoc = { key: string; name?: Localized; description?: Localized };

export function getProducts() {
  return sanity.fetch<ProductDoc[]>(`*[_type == "product"]{key, name, description}`, {}, NO_STORE);
}

export async function getProduct(key: string) {
  return (await getProducts()).find((p) => p.key === key) ?? null;
}

// --- Szablony e-maili ----------------------------------------------------------------

export async function getEmailTemplate(key: string, locale: Locale = DEFAULT_LOCALE) {
  const tpl = await sanityFresh.fetch<{ subject?: Localized; body?: Localized } | null>(
    `*[_type == "emailTemplate" && key == $key][0]{subject, body}`,
    { key },
    NO_STORE,
  );
  if (!tpl) throw new Error(`Brak szablonu e-maila w Sanity: ${key}`);
  return { subject: pick(tpl.subject, locale) ?? key, body: pick(tpl.body, locale) ?? "" };
}
