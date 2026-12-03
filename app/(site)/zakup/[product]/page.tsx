import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getRules } from "@/lib/calendar";
import { getCatalog } from "@/lib/catalog";
import { formatDate } from "@/lib/format";
import { formatMeeting } from "@/lib/lessons";
import { messageKey } from "@/lib/messages";
import { PRODUCTS, isProductKey, type ProductKey } from "@/lib/products";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { chooseSlots, choosePodcasts, parsePairs, parseStarts, podcastsNeeded, slotSpanSec, windowEnd } from "@/lib/purchaseFlow";
import { compatibleSlots } from "@/lib/slotConflicts";
import { windowWeeks } from "@/lib/validity";
import CreditOption from "../../_components/CreditOption";
import SlotWeek, { weekOf } from "../../_components/SlotWeek";
import PackageUnavailable from "../../_components/PackageUnavailable";
import LevelRequired from "../../_components/LevelRequired";
import { hasLevel } from "@/lib/level";
import { getPodcasts, getT, interpolate, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";

/**
 * Zakup w krokach (Etap 8, Etap 11): 1) podcasty (pakiet: 4 albo 8; pojedynczy podcast przychodzi z katalogu),
 * 2) terminy lekcji (50'): co najmniej pierwsza, dobrowolnie do wszystkich; reszta czeka w saldzie lekcji,
 * 3) podsumowanie, zasady, zgody i płatność. Stan kroków w adresie (GET),
 * każdy krok sprawdzany po stronie serwera; /api/checkout sprawdza wszystko jeszcze raz.
 */
type Search = { podcast?: string | string[]; slot?: string | string[]; error?: string; tydzien?: string } & Record<
  string,
  string | string[] | undefined
>;
const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function query(product: ProductKey, podcasts: string[], slots: number[], extra: Record<string, string> = {}) {
  const q = new URLSearchParams();
  podcasts.forEach((p) => q.append("podcast", p));
  slots.forEach((s) => q.append("slot", String(s)));
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return `/zakup/${product}?${q}`;
}

export default async function PurchasePage({
  params,
  searchParams,
}: {
  params: Promise<{ product: string }>;
  searchParams: Promise<Search>;
}) {
  const { product } = await params;
  if (!isProductKey(product)) notFound();
  const sp = await searchParams;
  const cfg = PRODUCTS[product];
  const podcastIds = list(sp.podcast);
  const starts = parseStarts(list(sp.slot));
  const rawError = messageKey(sp.error, ["purchase."]);
  // Brak poziomu ma własny komunikat z linkiem (LevelRequired), bez powtórzenia błędu nad nim.
  const error = rawError === "purchase.errNoLevel" ? undefined : rawError;

  const [t, catalog, session, rules] = await Promise.all([getT(), getCatalog(), getSession(), getRules()]);
  const workdays = new Set(rules.map((r) => r.weekday));
  const item = catalog[product];
  // Lekcja do podcastu: opis z {podcast} = tytuł wybranego podcastu (tytuły są jawne; własność sprawdza krok 1).
  const addonPodcast = cfg.ownedPodcast && podcastIds[0] ? (await getPodcasts([podcastIds[0]]))[0] : undefined;
  const podcastVar = addonPodcast ? `„${pick(addonPodcast.title) ?? addonPodcast._id}”` : t("purchase.addonPodcastFallback");
  const self = query(product, podcastIds, starts);

  const header = (
    <>
      <h1>{t("purchase.title")}</h1>
      <article className="card">
        <h2>{item.name}</h2>
        <p>{interpolate(item.description, { podcast: podcastVar })}</p>
        <p>
          <strong>{t("purchase.price", { price: item.price })}</strong>
        </p>
        {cfg.lessons > 0 && (
          <p className="muted">{t("purchase.window", { weeks: windowWeeks(product), date: formatDate(windowEnd(product)) })}</p>
        )}
      </article>
      {error && (
        <p className="error" role="alert">
          {t(error)}
        </p>
      )}
    </>
  );

  if (!session) {
    return (
      <main>
        {header}
        <p>
          {t("purchase.loginRequired")} <Link href={`/logowanie?next=${encodeURIComponent(self)}`}>{t("nav.login")}</Link>{" "}
          · <Link href="/rejestracja">{t("nav.signup")}</Link>
        </p>
      </main>
    );
  }
  const userId = session.user.id;
  if (!(await hasLevel(userId))) {
    return (
      <main>
        {header}
        <LevelRequired t={t} />
      </main>
    );
  }

  // Krok 1: podcasty.
  const choice = await choosePodcasts(userId, product, podcastIds);
  if (!choice.ok) {
    if (!choice.avail.ok) {
      return (
        <main>
          {header}
          <PackageUnavailable avail={choice.avail} t={t} />
        </main>
      );
    }
    // Pojedynczy podcast wybiera się w katalogu: nieprawidłowy albo posiadany → katalog.
    // Lekcja do podcastu: podcast musi być na koncie (przycisk „Dokup lekcję” w katalogu i na koncie).
    if (cfg.picks === 0) {
      const msg = cfg.ownedPodcast ? "purchase.errNotOwned" : choice.reason === "owned" ? "purchase.errOwned" : "purchase.errNotForSale";
      return (
        <main>
          {header}
          <p className="notice">{t(msg)}</p>
          <p>
            <Link href="/podcasty">{t("purchase.backToCatalog")}</Link>
          </p>
        </main>
      );
    }
    const need = podcastsNeeded(product);
    return (
      <main>
        {header}
        <h2>{t("purchase.step.podcasts", { n: need })}</h2>
        {podcastIds.length > 0 && <p className="error">{t("purchase.errPodcastCount", { n: need })}</p>}
        <form method="get" action={`/zakup/${product}`} className="form">
          {choice.options.map((p) => (
            <label key={p._id} className="check">
              <input type="checkbox" name="podcast" value={p._id} defaultChecked={podcastIds.includes(p._id)} />
              <span>
                {pick(p.title)} {p.level && <small className="muted">· {p.level}</small>}
                {p.topic && <small className="muted"> · {pick(p.topic)}</small>}
              </span>
            </label>
          ))}
          <button type="submit">{t("purchase.next")}</button>
        </form>
      </main>
    );
  }
  const chosen = choice.podcasts;
  const numbers = await getPodcastNumbers(chosen.map((p) => p._id));
  const podcastLabel = (p: (typeof chosen)[number]) => `${numbers.get(p._id) ?? p._id} · ${pick(p.title) ?? p._id}`;
  const pairs = parsePairs(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string"));
  const podcastsList = (
    <ul>
      {chosen.map((p) => (
        <li key={p._id}>
          {pick(p.title)} <small className="muted">· {t("podcast.id", { id: numbers.get(p._id) ?? p._id })}</small>
        </li>
      ))}
    </ul>
  );

  // Krok 2: terminy lekcji.
  let slots: { start: number; local: string }[] = [];
  if (cfg.lessons > 0) {
    const sc = await chooseSlots(product, starts);
    // Przełączanie tygodni (przycisk `tydzien`) zostawia kursanta w kroku 2, nawet gdy wybrał już komplet.
    const browsing = sp.tydzien !== undefined;
    if (!sc.ok || browsing) {
      // Kilka lekcji: pokazujemy tylko godziny niekolidujące z już wybranymi (te same reguły w przeglądarce).
      const multi = cfg.lessons > 1;
      const span = multi ? await slotSpanSec() : undefined;
      const picked = sc.free.filter((f) => starts.includes(f.start));
      const free = span !== undefined ? compatibleSlots(sc.free, picked, span) : sc.free;
      const week = browsing ? Number(sp.tydzien) || 0 : starts.length ? weekOf(Math.min(...starts)) : 0;
      return (
        <main>
          {header}
          <h2>{t("purchase.step.podcastsChosen")}</h2>
          {podcastsList}
          {cfg.picks > 0 && (
            <p>
              <Link href={query(product, [], [])}>{t("purchase.changePodcasts")}</Link>
            </p>
          )}
          <h2>{t("purchase.step.slots", { n: cfg.lessons })}</h2>
          {!sc.ok && sc.reason === "calendar" ? (
            <p className="error" role="alert">
              {t("purchase.errCalendar")}
            </p>
          ) : sc.free.length === 0 ? (
            <p className="notice">{t("purchase.errNoSlots", { n: cfg.lessons })}</p>
          ) : (
            <form method="get" action={`/zakup/${product}`} className="form">
              {!sc.ok && !browsing && starts.length > 0 && (
                <p className="error">
                  {t(
                    sc.reason === "taken" ? "purchase.errSlotTaken" : sc.reason === "overlap" ? "purchase.errSlotOverlap" : "purchase.errSlotCount",
                    { n: cfg.lessons },
                  )}
                </p>
              )}
              <p className="muted">{t("purchase.slotsHint", { n: cfg.lessons })}</p>
              {chosen.map((p) => (
                <input key={p._id} type="hidden" name="podcast" value={p._id} />
              ))}
              <SlotWeek
                slots={free}
                workdays={workdays}
                week={week}
                selected={picked.map((f) => f.start)}
                selectedSlots={picked}
                spanSec={span}
                type={cfg.lessons === 1 ? "radio" : "checkbox"}
                need={cfg.lessons > 1 ? cfg.lessons : undefined}
                t={t}
              />
              <button type="submit">{t("purchase.next")}</button>
            </form>
          )}
        </main>
      );
    }
    slots = sc.slots;
  }

  // Krok 3: podsumowanie i płatność.
  return (
    <main>
      {header}
      <h2>{t(chosen.length > 1 ? "purchase.step.podcastsChosen" : "purchase.step.podcastChosen")}</h2>
      {podcastsList}
      {slots.length > 0 && (
        <>
          <h2>{t("purchase.step.slotsChosen")}</h2>
          <ul>
            {slots.map((s) => (
              <li key={s.start}>
                {t("purchase.slotLine", { date: formatMeeting(s.local) })}
                {chosen.length === 1 && <small className="muted"> · {podcastLabel(chosen[0])}</small>}
              </li>
            ))}
          </ul>
          {slots.length < cfg.lessons && <p>{t("purchase.restInBalance", { n: cfg.lessons - slots.length })}</p>}
          <p>
            <Link href={query(product, chosen.map((p) => p._id), [])}>{t("purchase.changeSlots")}</Link>
          </p>
        </>
      )}
      <form method="post" action="/api/checkout" className="form">
        <input type="hidden" name="product" value={product} />
        {chosen.map((p) => (
          <input key={p._id} type="hidden" name="podcast" value={p._id} />
        ))}
        {slots.map((s) => (
          <input key={s.start} type="hidden" name="slot" value={s.start} />
        ))}
        {chosen.length > 1 && slots.length > 0 && (
          <fieldset>
            <legend>{t("purchase.slotPodcast")}</legend>
            {slots.map((s, i) => (
              <label key={s.start}>
                {formatMeeting(s.local)}{" "}
                <select name={`pair_${s.start}`} required defaultValue={pairs.get(s.start) ?? chosen[i]?._id}>
                  {chosen.map((p) => (
                    <option key={p._id} value={p._id}>
                      {podcastLabel(p)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
        )}
        {cfg.lessons > 0 && (
          // Zasady lekcji przed płatnością (Etap 11): 12 h, przepadek, spóźnienie, okno, przedłużenie, odstąpienie.
          <div className="card">
            <h3>{t("purchase.rulesTitle")}</h3>
            <p>{t("purchase.rules", { late: env.LATE_GRACE_MIN, extension: env.EXTENSION_WEEKS })}</p>
          </div>
        )}
        {cfg.lessons > 1 && (
          // Pakiet: kolejne terminy kursant wybiera sam spośród dostępnych (decyzja właściciela 3.12.2026).
          <label className="check">
            <input type="checkbox" name="booking_consent" required />
            <span>{t("purchase.consent.booking", { weeks: windowWeeks(product) })}</span>
          </label>
        )}
        <label className="check">
          <input type="checkbox" name="consent" required />
          <span>{t(cfg.lessons > 0 ? "purchase.consent.lessons" : "purchase.consent.podcast")}</span>
        </label>
        <CreditOption userId={userId} t={t} />
        <button type="submit">{t("purchase.submit")}</button>
        {slots.length > 0 && <p className="muted">{t("purchase.holdNote")}</p>}
      </form>
    </main>
  );
}
