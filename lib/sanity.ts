import { createClient } from "@sanity/client";
import { apiVersion, dataset, projectId } from "@/sanity/env";

export type Locale = "pl" | "uk";

export const sanity = createClient({ projectId, dataset, apiVersion, useCdn: true, perspective: "published" });

/** Pobiera teksty interfejsu dla podanych kluczy. Brakujący klucz zwraca sam klucz, żeby było go widać. */
export async function getStrings<K extends string>(keys: readonly K[], locale: Locale = "pl") {
  const rows = await sanity.fetch<{ key: string; value?: Record<Locale, string | undefined> }[]>(
    `*[_type == "uiString" && key in $keys]{key, value}`,
    { keys: [...keys] },
  );
  const map = new Map(rows.map((r) => [r.key, r.value?.[locale] ?? r.value?.pl]));
  return Object.fromEntries(keys.map((k) => [k, map.get(k) ?? k])) as Record<K, string>;
}
