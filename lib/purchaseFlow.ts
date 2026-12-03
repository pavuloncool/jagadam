import { env } from "cloudflare:workers";
import { CalendarUnavailable, freeSlots, getSettings, type Slot } from "@/lib/calendar";
import { getUserLevel } from "@/lib/level";
import { listOwnedPodcasts } from "@/lib/ownedPodcasts";
import { PRODUCTS, type ProductKey } from "@/lib/products";
import { getOnSaleIds, getSellablePodcast, isSellable, packageAvailability, type PackageAvailability } from "@/lib/sale";
import { getAllPodcasts, type Podcast } from "@/lib/sanity";
import { selectionOk } from "@/lib/slotConflicts";
import { windowWeeks } from "@/lib/validity";

/**
 * Zakup = wybór podcastów + rezerwacja lekcji + płatność (Etap 8). Te same sprawdzenia na stronie
 * /zakup/[product] (kroki) i w /api/checkout (przed trzymaniem terminów i Stripe).
 */

/** Ile podcastów wybiera się w produkcie: pakiety mają `picks`, pozostałe jeden. */
export const podcastsNeeded = (product: ProductKey) => PRODUCTS[product].picks || 1;

/** Koniec okna rezerwacji liczonego od dziś (12 tygodni). */
export const windowEnd = (product: ProductKey, now = Math.floor(Date.now() / 1000)) => now + windowWeeks(product) * 7 * 86400;

export type PodcastChoice =
  | { ok: true; podcasts: Podcast[] }
  | { ok: false; reason: "count" | "invalid" | "owned" | "notOwned"; options: Podcast[]; avail: PackageAvailability };

/** Podcasty do wyboru: wystawione, nieposiadane; najpierw poziom kursanta. */
async function options(userId: string) {
  const [all, onSale, owned, { level }] = await Promise.all([
    getAllPodcasts(),
    getOnSaleIds(),
    env.DB.prepare("SELECT podcast_id FROM entitlements WHERE user_id = ?").bind(userId).all<{ podcast_id: string }>(),
    getUserLevel(userId),
  ]);
  const has = new Set(owned.results.map((r) => r.podcast_id));
  return {
    owned: has,
    list: all
      .filter((p) => isSellable(p, onSale) && !has.has(p._id))
      .sort((a, b) => Number(b.level === level) - Number(a.level === level) || (a.level ?? "").localeCompare(b.level ?? "")),
  };
}

export async function choosePodcasts(userId: string, product: ProductKey, ids: string[]): Promise<PodcastChoice> {
  if (PRODUCTS[product].ownedPodcast) return chooseOwnedPodcast(userId, ids);
  const need = podcastsNeeded(product);
  const [{ owned, list }, avail] = await Promise.all([
    options(userId),
    PRODUCTS[product].picks > 0 ? packageAvailability(userId, need) : Promise.resolve({ ok: true } as const),
  ]);
  const unique = [...new Set(ids)];
  if (unique.length !== need) return { ok: false, reason: "count", options: list, avail };
  if (unique.some((id) => owned.has(id))) return { ok: false, reason: "owned", options: list, avail };
  const byId = new Map(list.map((p) => [p._id, p]));
  if (unique.some((id) => !byId.has(id))) return { ok: false, reason: "invalid", options: list, avail };
  // Świeże dane (ćwiczenia, nagranie) dla wybranych: ta sama reguła co getSellablePodcast.
  const fresh = await Promise.all(unique.map((id) => getSellablePodcast(id)));
  if (fresh.some((p) => !p)) return { ok: false, reason: "invalid", options: list, avail };
  return { ok: true, podcasts: fresh as Podcast[] };
}

/**
 * Lekcja do podcastu (`lesson_addon`): podcast musi być na koncie (kupiony albo z prezentu, nie demo).
 * Nie sprawdzamy wystawienia do sprzedaży: podcast z oferty albo na zamówienie też się liczy.
 */
async function chooseOwnedPodcast(userId: string, ids: string[]): Promise<PodcastChoice> {
  const owned = await listOwnedPodcasts(userId);
  const unique = [...new Set(ids)];
  const fail = (reason: "count" | "notOwned") =>
    ({ ok: false, reason, options: owned.map((o) => o.podcast), avail: { ok: true } }) as PodcastChoice;
  if (unique.length !== 1) return fail("count");
  const hit = owned.find((o) => o.id === unique[0]);
  return hit ? { ok: true, podcasts: [hit.podcast] } : fail("notOwned");
}

/**
 * Przypisanie podcastów do terminów (każda lekcja dotyczy jednego podcastu z zakupu).
 * `pairs`: start → podcast z formularza. Pakiet = n × (podcast + lekcja): przy zakupie kursant rezerwuje od 1
 * do n terminów, każdy podcast najwyżej raz (podcasty bez terminu dostają lekcję z salda później).
 * Jeden podcast (Podcast + lekcja, lekcja do podcastu): przypisany do terminu automatycznie.
 */
export function pairSlots(
  podcastIds: string[],
  starts: number[],
  pairs: Map<number, string>,
): { start: number; podcastId: string }[] | null {
  if (podcastIds.length === 1) return starts.map((start) => ({ start, podcastId: podcastIds[0] }));
  const out = starts.map((start) => ({ start, podcastId: pairs.get(start) ?? "" }));
  const used = out.map((o) => o.podcastId);
  if (used.some((id) => !podcastIds.includes(id))) return null;
  if (new Set(used).size !== used.length || used.length > podcastIds.length) return null;
  return out;
}

/** Pary termin → podcast z formularza (pola `pair_<start>`). */
export function parsePairs(entries: Iterable<[string, string | FormDataEntryValue]>) {
  const m = new Map<number, string>();
  for (const [k, v] of entries) {
    const hit = /^pair_(\d+)$/.exec(k);
    if (hit && typeof v === "string") m.set(Number(hit[1]), v);
  }
  return m;
}

export type SlotChoice =
  | { ok: true; slots: Slot[]; free: Slot[] }
  | { ok: false; reason: "count" | "taken" | "overlap" | "calendar"; free: Slot[] };

/**
 * Terminy lekcji przy zakupie (Etap 11): co najmniej jeden (pierwsza lekcja), najwyżej tyle, ile lekcji;
 * wszystkie wolne i w oknie zakupu. Pozostałe lekcje kursant umawia później z salda.
 */
export async function chooseSlots(product: ProductKey, starts: number[]): Promise<SlotChoice> {
  const need = PRODUCTS[product].lessons;
  let free: Slot[];
  try {
    free = await freeSlots(windowEnd(product));
  } catch (e) {
    if (e instanceof CalendarUnavailable) return { ok: false, reason: "calendar", free: [] };
    throw e;
  }
  const unique = [...new Set(starts)];
  if (unique.length < 1 || unique.length > need) return { ok: false, reason: "count", free };
  const byStart = new Map(free.map((s) => [s.start, s]));
  if (unique.some((s) => !byStart.has(s))) return { ok: false, reason: "taken", free };
  // Wybrane terminy nie mogą się nakładać między sobą (z przerwą) ani przekraczać limitu dziennego;
  // strona zakupu w ogóle ich nie pokazuje, to samo sprawdza SQL przy trzymaniu. Tu: czytelny komunikat.
  const sorted = unique.sort((a, b) => a - b).map((x) => byStart.get(x)!);
  if (!selectionOk(sorted, await slotSpanSec())) return { ok: false, reason: "overlap", free };
  return { ok: true, slots: sorted, free };
}

/** Najmniejszy odstęp między początkami dwóch lekcji: lekcja + przerwa (s). */
export async function slotSpanSec() {
  const s = await getSettings();
  return (s.lesson_min + s.buffer_min) * 60;
}

export const parseStarts = (values: (string | FormDataEntryValue)[]) =>
  values.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
