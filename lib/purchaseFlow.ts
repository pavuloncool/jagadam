import { env } from "cloudflare:workers";
import { CalendarUnavailable, freeSlots, getSettings, type Slot } from "@/lib/calendar";
import { getUserLevel } from "@/lib/level";
import { PRODUCTS, type ProductKey } from "@/lib/products";
import { getOnSaleIds, getSellablePodcast, isSellable, packageAvailability, type PackageAvailability } from "@/lib/sale";
import { getAllPodcasts, type Podcast } from "@/lib/sanity";
import { windowWeeks } from "@/lib/validity";

/**
 * Zakup = wybór podcastów + rezerwacja lekcji + płatność (Etap 8). Te same sprawdzenia na stronie
 * /zakup/[product] (kroki) i w /api/checkout (przed trzymaniem terminów i Stripe).
 */

/** Ile podcastów wybiera się w produkcie: pakiety mają `picks`, pozostałe jeden. */
export const podcastsNeeded = (product: ProductKey) => PRODUCTS[product].picks || 1;

/** Koniec okna rezerwacji liczonego od dziś (4 tygodnie, pakiet 8: 8 tygodni). */
export const windowEnd = (product: ProductKey, now = Math.floor(Date.now() / 1000)) => now + windowWeeks(product) * 7 * 86400;

export type PodcastChoice =
  | { ok: true; podcasts: Podcast[] }
  | { ok: false; reason: "count" | "invalid" | "owned"; options: Podcast[]; avail: PackageAvailability };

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

export type SlotChoice =
  | { ok: true; slots: Slot[]; free: Slot[] }
  | { ok: false; reason: "count" | "taken" | "overlap" | "calendar"; free: Slot[] };

/** Terminy lekcji: dokładnie tyle, ile lekcji, wszystkie wolne i w oknie zakupu. */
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
  if (unique.length !== need) return { ok: false, reason: "count", free };
  const byStart = new Map(free.map((s) => [s.start, s]));
  if (unique.some((s) => !byStart.has(s))) return { ok: false, reason: "taken", free };
  // Wybrane terminy nie mogą się nakładać między sobą (z przerwą) ani przekraczać limitu dziennego;
  // to samo sprawdza SQL przy trzymaniu, tu tylko dla czytelnego komunikatu.
  const s = await getSettings();
  const span = (s.lesson_min + s.buffer_min) * 60;
  const sorted = unique.sort((a, b) => a - b).map((x) => byStart.get(x)!);
  const perDay = new Map<string, number>();
  for (const [i, slot] of sorted.entries()) {
    perDay.set(slot.date, (perDay.get(slot.date) ?? 0) + 1);
    if (i > 0 && slot.start - sorted[i - 1].start < span) return { ok: false, reason: "overlap", free };
  }
  if ([...perDay.values()].some((n) => n > s.max_per_day)) return { ok: false, reason: "overlap", free };
  return { ok: true, slots: sorted, free };
}

export const parseStarts = (values: (string | FormDataEntryValue)[]) =>
  values.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
