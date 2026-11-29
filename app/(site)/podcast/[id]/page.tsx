import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canAccessPodcast, getPlaybackPosition } from "@/lib/access";
import { listExercises, toPublic } from "@/lib/exercises";
import { EXERCISE_LABEL_KEYS, PLAYER_LABEL_KEYS } from "@/lib/playerLabels";
import { getPodcast, getStrings, getT, pick } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import AudioPlayer from "../../_components/AudioPlayer";
import Exercises from "./Exercises";

/** Podcast z playerem i ćwiczeniami. Dostęp: demo dla każdego, reszta po zakupie lub prezencie. */
export default async function PodcastPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [session, podcast] = await Promise.all([getSession(), getPodcast(id)]);
  if (!podcast) notFound();
  if (!podcast.isDemo && !session) redirect(`/logowanie?next=${encodeURIComponent(`/podcast/${id}`)}`);
  if (!(await canAccessPodcast(session?.user, podcast))) redirect("/podcasty");

  const [t, playerLabels, exerciseLabels, exercises, position] = await Promise.all([
    getT(),
    getStrings(PLAYER_LABEL_KEYS),
    getStrings(EXERCISE_LABEL_KEYS),
    listExercises(id),
    session ? getPlaybackPosition(session.user.id, id) : Promise.resolve(0),
  ]);

  return (
    <main>
      <p>
        <Link href={session ? "/konto" : "/"}>{t("podcast.back")}</Link>
      </p>
      <h1>
        {pick(podcast.title)} {podcast.level && <small className="muted">· {podcast.level}</small>}
      </h1>
      {podcast.description && <p>{pick(podcast.description)}</p>}

      <AudioPlayer
        podcastId={podcast._id}
        chapters={(podcast.chapters ?? []).map((c) => ({ key: c._key, title: pick(c.title) ?? "", startSec: c.startSec }))}
        labels={playerLabels}
        initialPosition={position}
        saveProgress={Boolean(session)}
      />

      {exercises.length > 0 && (
        <Exercises
          podcastId={podcast._id}
          // Tylko treść zadań: odpowiedzi i wyjaśnienia nie trafiają do przeglądarki przed wysłaniem.
          exercises={exercises.map(toPublic)}
          labels={exerciseLabels}
          loggedIn={Boolean(session)}
        />
      )}
    </main>
  );
}
