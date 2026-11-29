import { pick, type Podcast, type T } from "@/lib/sanity";
import AudioPlayer from "./AudioPlayer";

export default function PodcastCard({ podcast, t, badge }: { podcast: Podcast; t: T; badge?: string }) {
  return (
    <article className="card">
      <h3>
        {pick(podcast.title)} {podcast.level && <small className="muted">· {podcast.level}</small>}
        {badge && <small className="badge">{badge}</small>}
      </h3>
      {podcast.description && <p>{pick(podcast.description)}</p>}
      <AudioPlayer
        podcastId={podcast._id}
        chapters={(podcast.chapters ?? []).map((c) => ({
          key: c._key,
          title: pick(c.title) ?? "",
          startSec: c.startSec,
        }))}
        labels={{ loading: t("player.loading"), error: t("player.error"), chapters: t("player.chapters") }}
      />
    </article>
  );
}
