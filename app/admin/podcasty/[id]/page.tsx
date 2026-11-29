import Link from "next/link";
import { notFound } from "next/navigation";
import { listExercises } from "@/lib/exercises";
import { getPodcast, getStrings, getT, pick } from "@/lib/sanity";
import { studioUrl } from "@/sanity/env";
import AudioPlayer from "../../../(site)/_components/AudioPlayer";
import { PLAYER_LABEL_KEYS } from "@/lib/playerLabels";
import { createExercise, deleteExercise, moveExercise, updateExercise } from "./actions";
import AudioUpload from "./AudioUpload";
import ExerciseForm from "./ExerciseForm";
import ExercisePreview from "./ExercisePreview";

const UPLOAD_KEYS = [
  "admin.audio.file",
  "admin.audio.upload",
  "admin.audio.uploading",
  "admin.audio.done",
  "admin.audio.errType",
  "admin.audio.errSize",
  "admin.audio.errEmpty",
  "admin.audio.errSanity",
  "admin.audio.errNoPodcast",
  "admin.audio.errGeneric",
] as const;

export default async function AdminPodcast({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string; edit?: string }>;
}) {
  const { id: rawId } = await params;
  const id = decodeURIComponent(rawId);
  const { error, ok, edit } = await searchParams;
  const [t, podcast, exercises, uploadLabels] = await Promise.all([
    getT(),
    getPodcast(id, { fresh: true }),
    listExercises(id),
    getStrings(UPLOAD_KEYS),
  ]);
  if (!podcast) notFound();

  return (
    <>
      <p>
        <Link href="/admin/podcasty">← {t("admin.nav.podcasts")}</Link>
      </p>
      <h1>{pick(podcast.title)}</h1>
      <p className="muted">
        {podcast.level} · {podcast.isDemo ? t("admin.podcast.demo") : t("admin.podcast.paid")} ·{" "}
        <a href={`${studioUrl}/structure/podcast;${encodeURIComponent(podcast._id)}`} target="_blank" rel="noreferrer">
          {t("admin.podcast.editInStudio")}
        </a>
      </p>

      {error && <p className="error" role="alert">{t(error)}</p>}
      {ok && <p className="notice">{t(ok)}</p>}

      <section>
        <h2>{t("admin.audio.title")}</h2>
        {podcast.audioKey ? (
          <>
            <p className="muted">
              {t("admin.audio.current")}: <code>{podcast.audioKey}</code>
            </p>
            <AudioPlayer
              podcastId={podcast._id}
              labels={await getStrings(PLAYER_LABEL_KEYS)}
            />
          </>
        ) : (
          <p className="muted">{t("admin.audio.none")}</p>
        )}
        <AudioUpload podcastId={podcast._id} labels={uploadLabels} />
      </section>

      <section>
        <h2>{t("admin.ex.title", { n: exercises.length })}</h2>
        {exercises.length === 0 && <p className="muted">{t("admin.ex.empty")}</p>}
        <ol className="exercises">
          {exercises.map((ex, i) => (
            <li key={ex.id} className="card">
              <p className="muted">
                {t(`admin.ex.type.${ex.type}`)}
              </p>
              <ExercisePreview exercise={ex} t={t} />
              <div className="row">
                <form action={moveExercise.bind(null, id, ex.id, "up")}>
                  <button type="submit" disabled={i === 0}>
                    {t("admin.ex.up")}
                  </button>
                </form>
                <form action={moveExercise.bind(null, id, ex.id, "down")}>
                  <button type="submit" disabled={i === exercises.length - 1}>
                    {t("admin.ex.down")}
                  </button>
                </form>
                <form action={deleteExercise.bind(null, id, ex.id)}>
                  <button type="submit">{t("admin.ex.delete")}</button>
                </form>
              </div>
              <details open={edit === String(ex.id)}>
                <summary>{t("admin.ex.edit")}</summary>
                <ExerciseForm
                  t={t}
                  exercise={ex}
                  action={updateExercise.bind(null, id, ex.id)}
                  submitLabel={t("admin.ex.save")}
                />
              </details>
            </li>
          ))}
        </ol>

        <h3>{t("admin.ex.add")}</h3>
        <ExerciseForm t={t} action={createExercise.bind(null, id)} submitLabel={t("admin.ex.add")} />
      </section>
    </>
  );
}
