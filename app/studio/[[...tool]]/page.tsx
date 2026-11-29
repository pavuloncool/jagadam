import Studio from "./Studio";

export const dynamic = "force-static";
export const metadata = { robots: { index: false } };

export default function StudioPage() {
  return <Studio />;
}
