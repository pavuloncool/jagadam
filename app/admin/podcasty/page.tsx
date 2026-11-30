import { env } from "cloudflare:workers";
import Link from "next/link";
import { getPodcastNumbers } from "@/lib/podcastNumber";
import { getOnSaleIds, isSellable } from "@/lib/sale";
import { getAllPodcasts, getT, pick } from "@/lib/sanity";

export default async function AdminPodcasts() {
  const [t, podcasts, onSale, counts] = await Promise.all([
    getT(),
    getAllPodcasts(),
    getOnSaleIds(),
    env.DB.prepare("SELECT podcast_id, COUNT(*) AS n FROM exercises GROUP BY podcast_id").all<{
      podcast_id: string;
      n: number;
    }>(),
  ]);
  // Numery nadawane od najstarszego podcastu (lista jest od najnowszego).
  const numbers = await getPodcastNumbers(podcasts.map((p) => p._id).reverse());
  const exCount = new Map(counts.results.map((r) => [r.podcast_id, r.n]));

  return (
    <>
      <h1>{t("admin.podcasts.title")}</h1>
      <p className="muted">{t("admin.podcasts.hint")}</p>
      <table>
        <thead>
          <tr>
            <th>{t("admin.podcasts.colTitle")}</th>
            <th>{t("admin.podcasts.colId")}</th>
            <th>{t("admin.podcasts.colLevel")}</th>
            <th>{t("admin.podcasts.colAudio")}</th>
            <th>{t("admin.podcasts.colExercises")}</th>
            <th>{t("admin.podcasts.colDemo")}</th>
            <th>{t("admin.podcasts.colSale")}</th>
          </tr>
        </thead>
        <tbody>
          {podcasts.map((p) => (
            <tr key={p._id}>
              <td>
                <Link href={`/admin/podcasty/${encodeURIComponent(p._id)}`}>{pick(p.title) ?? p._id}</Link>
              </td>
              <td>
                {numbers.get(p._id)}
              </td>
              <td>{p.level}</td>
              <td>{p.audioKey ? t("admin.yes") : t("admin.no")}</td>
              <td>{exCount.get(p._id) ?? 0}</td>
              <td>{p.isDemo ? t("admin.yes") : ""}</td>
              <td>
                {p.isDemo || p.isPrivate
                  ? ""
                  : isSellable(p, onSale) && (exCount.get(p._id) ?? 0) > 0
                    ? t("admin.yes")
                    : t("admin.sale.off")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
