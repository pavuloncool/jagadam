import { env } from "cloudflare:workers";
import { isAdmin } from "@/lib/admin";
import type { Podcast } from "@/lib/sanity";

type User = { id: string; role?: string } | null | undefined;

/** Demo: każdy. Pozostałe: admin albo wpis w entitlements. */
export async function canAccessPodcast(user: User, podcast: Pick<Podcast, "_id" | "isDemo">) {
  if (podcast.isDemo) return true;
  if (!user) return false;
  if (isAdmin(user)) return true;
  const row = await env.DB.prepare("SELECT 1 FROM entitlements WHERE user_id = ? AND podcast_id = ?")
    .bind(user.id, podcast._id)
    .first();
  return row !== null;
}

export async function getPlaybackPosition(userId: string, podcastId: string) {
  const row = await env.DB.prepare("SELECT position_sec FROM playback_progress WHERE user_id = ? AND podcast_id = ?")
    .bind(userId, podcastId)
    .first<{ position_sec: number }>();
  return row?.position_sec ?? 0;
}
