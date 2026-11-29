import { getStrings } from "@/lib/sanity";

export const dynamic = "force-dynamic";

const KEYS = ["home.title", "home.intro"] as const;

export default async function Home() {
  const t = await getStrings(KEYS);
  return (
    <main>
      <h1>{t["home.title"]}</h1>
      <p>{t["home.intro"]}</p>
    </main>
  );
}
