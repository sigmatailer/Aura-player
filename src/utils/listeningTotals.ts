/**
 * One set of rules for "how many plays, how much time", used everywhere: the live counter,
 * the event sent to the server, the sync that rebuilds totals from the server, and other
 * people's profiles. Different rules in different places is what made numbers jump and roll back.
 */

/** A listen counts as a play once this much of it was heard (half of a track shorter than a minute) */
export const MIN_PLAY_SECONDS = 30;

/** Seconds that count: what was heard, never more than the track itself */
export const countedSeconds = (listened: number, duration: number) => {
  const heard = Math.max(0, Math.round(listened || 0));
  const dur = Math.max(0, Math.round(duration || 0));
  return dur > 0 ? Math.min(heard, dur) : heard;
};

/** Is it a play? Judged only by what was heard: seeking to the end and letting it finish isn't */
export const isRealPlay = (heard: number, duration: number) =>
  heard >= (duration > 0 ? Math.min(MIN_PLAY_SECONDS, duration * 0.5) : MIN_PLAY_SECONDS);

export interface ListeningEvent {
  id?: string;
  track_id?: string;
  title?: string;
  artist?: string;
  listened_seconds?: number;
  total_duration?: number;
  is_completed?: boolean;
  is_skipped?: boolean;
  device_info?: string;
  /** not in the server's collection (it has no date fields); kept for when it gets one */
  created?: string;
}

export interface ListeningTotals {
  plays: number;
  seconds: number;
  completed: number;
  skipped: number;
  perTrack: Record<string, { trackId: string; title: string; artist: string; plays: number; seconds: number; last: number }>;
}

/**
 * Totals from a user's listening events: every record is one listen.
 * The server's events carry no date. An earlier "same track within 6 s = duplicate" check read
 * that missing date as the same moment for all of them, so every listen of a track after the
 * first was thrown away: repeats were counted on the device, then rolled back by the next sync.
 * Duplicates are only judged by time when a date is really there.
 */
export function totalsFromEvents(items: ListeningEvent[]): ListeningTotals {
  const out: ListeningTotals = { plays: 0, seconds: 0, completed: 0, skipped: 0, perTrack: {} };
  const seen = new Set<string>();
  let prev: ListeningEvent | null = null;
  for (const e of items) {
    // Undated events come in the order they were saved. The same partial listen right after
    // itself (same seconds, same device) is the old double send; a whole track again right
    // after itself is a real repeat and counts.
    const before = prev;
    prev = e;
    if (!e.created && before && before.track_id === e.track_id && before.listened_seconds === e.listened_seconds
      && before.device_info === e.device_info && !!before.is_completed === !!e.is_completed
      && !((e.total_duration || 0) > 0 && (e.listened_seconds || 0) >= (e.total_duration || 0) * 0.9)) continue;
    const at = e.created ? new Date(e.created).getTime() : NaN;
    const key = e.track_id || `${e.title}__${e.artist}`;
    if (e.id && seen.has(e.id)) continue;
    if (e.id) seen.add(e.id);
    if (Number.isFinite(at)) {
      // same track, same heard seconds, within 6 s: a duplicate send, not a new listen
      const dupe = `${key}_${e.listened_seconds}_${Math.floor(at / 6000)}`;
      if (seen.has(dupe)) continue;
      seen.add(dupe);
    }
    const dur = e.total_duration || 0;
    const sec = countedSeconds(e.listened_seconds || 0, dur);
    const play = isRealPlay(sec, dur);
    out.seconds += sec;
    if (play) out.plays++;
    if (e.is_completed) out.completed++;
    if (e.is_skipped) out.skipped++;
    const t = out.perTrack[key] ||= { trackId: e.track_id || '', title: e.title || '', artist: e.artist || '', plays: 0, seconds: 0, last: 0 };
    t.seconds += sec;
    if (play) t.plays++;
    if (Number.isFinite(at)) t.last = Math.max(t.last, at);
  }
  return out;
}

/** "26,1": hours with one decimal, as the profile shows them */
export const formatHours = (seconds: number, plays = 0) => {
  const hrs = Math.max(0, seconds || 0) / 3600;
  if (hrs < 0.1) return plays > 0 || seconds > 0 ? '0,1' : '0,0';
  return hrs.toFixed(1).replace('.', ',');
};
