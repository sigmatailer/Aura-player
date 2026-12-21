import { pocketBaseService as cloud } from "../services/PocketBaseService";
import { mergeAccount } from "../utils/mergeAccount";
export { mergeAccount };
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
// Desktop publishes totals that include time heard before the current track finishes.
// A snapshot can cover the event list or trail it. Never add both histories together.
export function progress(rows:ListeningEvent[], snapshot?:ListenStats) {
  const events=summary(rows);
  if(!snapshot || snapshot.plays<events.plays || snapshot.seconds<events.seconds) return events;
  return {plays:snapshot.plays, seconds:snapshot.seconds, completed:Math.max(events.completed,snapshot.completed)};
}
export function desktopStats(data:any):ListenStats|undefined {
  const plays=Number(data?.totalPlays),seconds=Number(data?.totalSeconds),completed=Number(data?.completedPlays||0);
  if(![plays,seconds,completed].every(x=>Number.isSafeInteger(x)&&x>=0)||completed>plays)return;
  return {plays,seconds,completed};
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
export async function getPerson(id: string) {
  const [record, fields] = await Promise.all([
    cloud.pb.collection("users").getOne(id, { requestKey: null }),
    cloud.getCloudCustomization(id, true).catch(() => null),
  ]);
  return mergeAccount(cloud.formatUserRecord(record), fields || {});
}
