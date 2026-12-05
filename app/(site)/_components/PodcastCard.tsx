import Link from "next/link";
import { PLAYER_LABEL_KEYS } from "@/lib/playerLabels";
import { getStrings, pick, type Podcast, type T } from "@/lib/sanity";
import AudioPlayer from "./AudioPlayer";

/**
 * Karta podcastu. Z `player` pokazuje player od razu (demo na stronie głównej);
 * zawsze prowadzi do strony podcastu z ćwiczeniami.
 */
export default async function PodcastCard({
  podcast,
  t,
  badge,
  player = false,
  number,
  addLessonHref,
  bookHref,
  withdraw = [],
  description = true,
}: {
  podcast: Podcast;
  t: T;
  badge?: string;
  player?: boolean;
  /** Krótki numer podcastu (np. P-007, do reklamacji): na „Moje konto”. */
  number?: string;
  /** „Dokup lekcję” do tego podcastu (tylko posiadany, nie demo). */
  addLessonHref?: string;
  /** „Umów lekcję” do tego podcastu, gdy w saldzie jest pasująca wolna lekcja (wtedy bez „Dokup lekcję”). */
  bookHref?: string;
  /** „Odstąp od umowy” (14 dni, nieodbyte lekcje): jeden link na zakup, którego dotyczy ten podcast. */
  withdraw?: { href: string; label: string }[];
  /** Opis podcastu; na „Moje konto” bez opisu (kursant zna kupiony podcast, opis jest na stronie podcastu). */
  description?: boolean;
}) {
  const href = `/podcast/${encodeURIComponent(podcast._id)}`;
  return (
    <article className="card">
      <h3>
        <Link href={href}>{pick(podcast.title)}</Link>{" "}
        {podcast.level && <small className="muted">· {podcast.level}</small>}
        {number && <small className="muted"> · {number}</small>}
        {badge && <small className="badge">{badge}</small>}
      </h3>
      {description && podcast.description && <p>{pick(podcast.description)}</p>}
      {player && (
        <AudioPlayer
          podcastId={podcast._id}
          chapters={(podcast.chapters ?? []).map((c) => ({ key: c._key, title: pick(c.title) ?? "", startSec: c.startSec }))}
          labels={await getStrings(PLAYER_LABEL_KEYS)}
        />
      )}
      <p>
        <Link href={href}>{t("podcast.open")}</Link>
        {bookHref && (
          <>
            {" · "}
            <Link href={bookHref}>{t("account.booking.book")}</Link>
          </>
        )}
        {addLessonHref && (
          <>
            {" · "}
            <Link href={addLessonHref}>{t("account.addLesson")}</Link>
          </>
        )}
        {withdraw.map((w) => (
          <span key={w.href}>
            {" · "}
            <Link href={w.href}>{w.label}</Link>
          </span>
        ))}
      </p>
    </article>
  );
}
