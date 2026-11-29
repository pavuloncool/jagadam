import { env } from "cloudflare:workers";
import { redirect } from "next/navigation";
import { getPodcasts, getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import PodcastCard from "../_components/PodcastCard";

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/logowanie");

  const { results } = await env.DB.prepare(
    "SELECT podcast_id, source FROM entitlements WHERE user_id = ? ORDER BY created_at",
  )
    .bind(session.user.id)
    .all<{ podcast_id: string; source: string }>();

  const [t, podcasts] = await Promise.all([getT(), getPodcasts(results.map((r) => r.podcast_id))]);
  const byId = new Map(podcasts.map((p) => [p._id, p]));

  return (
    <main>
      <h1>{t("account.title")}</h1>
      <p>{t("account.hello", { name: session.user.name })}</p>

      <h2>{t("account.podcasts")}</h2>
      {results.length === 0 && <p className="muted">{t("account.empty")}</p>}
      {results.map((r) => {
        const p = byId.get(r.podcast_id);
        if (!p) return null;
        return (
          <PodcastCard key={p._id} podcast={p} t={t} badge={r.source === "demo" ? t("account.demoBadge") : undefined} />
        );
      })}
    </main>
  );
}
