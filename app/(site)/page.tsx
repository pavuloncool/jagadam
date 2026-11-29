import Link from "next/link";
import { getDemoPodcasts, getT } from "@/lib/sanity";
import { getSession } from "@/lib/session";
import PodcastCard from "./_components/PodcastCard";

export default async function Home() {
  const [t, demos, session] = await Promise.all([getT(), getDemoPodcasts(), getSession()]);
  return (
    <main>
      <h1>{t("home.title")}</h1>
      <p>{t("home.intro")}</p>

      {demos.length > 0 && (
        <section>
          <h2>{t("home.demoHeading")}</h2>
          <p className="muted">{t("home.demoNote")}</p>
          {demos.map((p) => (
            <PodcastCard key={p._id} podcast={p} t={t} player />
          ))}
        </section>
      )}

      {!session && (
        <p>
          <Link href="/rejestracja">{t("home.cta")}</Link>
        </p>
      )}
    </main>
  );
}
