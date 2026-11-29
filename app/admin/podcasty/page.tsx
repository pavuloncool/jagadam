import { env } from "cloudflare:workers";
import Link from "next/link";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";

export default async function AdminPodcasts() {
  const [t, podcasts, counts] = await Promise.all([
    getT(),
    getAllPodcasts(),
    env.DB.prepare("SELECT podcast_id, COUNT(*) AS n FROM exercises GROUP BY podcast_id").all<{
      podcast_id: string;
      n: number;
    }>(),
  ]);
  const exCount = new Map(counts.results.map((r) => [r.podcast_id, r.n]));

  return (
    <>
      <h1>{t("admin.podcasts.title")}</h1>
      <p className="muted">{t("admin.podcasts.hint")}</p>
      <table>
        <thead>
          <tr>
            <th>{t("admin.podcasts.colTitle")}</th>
            <th>{t("admin.podcasts.colLevel")}</th>
            <th>{t("admin.podcasts.colAudio")}</th>
            <th>{t("admin.podcasts.colExercises")}</th>
            <th>{t("admin.podcasts.colDemo")}</th>
          </tr>
        </thead>
        <tbody>
          {podcasts.map((p) => (
            <tr key={p._id}>
              <td>
                <Link href={`/admin/podcasty/${encodeURIComponent(p._id)}`}>{pick(p.title) ?? p._id}</Link>
              </td>
              <td>{p.level}</td>
              <td>{p.audioKey ? t("admin.yes") : t("admin.no")}</td>
              <td>{exCount.get(p._id) ?? 0}</td>
              <td>{p.isDemo ? t("admin.yes") : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
