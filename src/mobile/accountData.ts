import { pocketBaseService as cloud } from "../services/PocketBaseService";
import type { CloudUser } from "../store/useAuthStore";
import {
  totalsFromEvents,
  type ListeningEvent,
} from "../utils/listeningTotals";
import { type ListenStats } from "../utils/levels";

export async function listens(id: string) {
  return (await cloud.pb.collection("wave_analytics").getFullList({
    filter: cloud.pb.filter(
      'user = {:id} && track_id != "__aura_user_card__"',
      { id },
    ),
    fields:
      "id,track_id,title,artist,listened_seconds,total_duration,is_completed,is_skipped,created,device_info",
    batch: 500,
    requestKey: null,
  })) as ListeningEvent[];
}
export function summary(rows: ListeningEvent[]): ListenStats {
  const { plays, seconds, completed } = totalsFromEvents(rows);
  return { plays, seconds, completed };
}
export const cacheKey = (id: string) => "aura-level-v1-" + id;
export function lastTotals(id: string): ListenStats | undefined {
  try {
    return (
      JSON.parse(localStorage.getItem(cacheKey(id)) || "null") || undefined
    );
  } catch {
    return;
  }
}
export function mergeAccount(base: CloudUser, data: Record<string, any>) {
  const result = { ...base };
  for (const k of [
    "banner",
    "bgUrl",
    "nicknameFont",
    "nicknameEffect",
    "profileColor",
    "bio",
    "status",
    "discord",
    "telegram",
    "website",
    "pinnedTrackId",
    "pinnedTrackTitle",
    "pinnedTrackArtist",
    "pinnedTrackCover",
  ] as const)
    if (typeof data[k] === "string") Object.assign(result, { [k]: data[k] });
  if ("decor" in data) result.decor = data.decor || {};
  if (
    typeof data.avatar === "string" &&
    ((/^https?:/.test(data.avatar) &&
      !data.avatar.includes("/api/files/users/") &&
      !data.avatar.includes("/api/files/_pb_users_auth_/")) ||
      !base.avatar)
  )
    result.avatar = data.avatar;
  return result;
}
export async function getPerson(id: string) {
  const [record, fields] = await Promise.all([
    cloud.pb.collection("users").getOne(id, { requestKey: null }),
    cloud.getCloudCustomization(id, true).catch(() => null),
  ]);
  return mergeAccount(cloud.formatUserRecord(record), fields || {});
}
