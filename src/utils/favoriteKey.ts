import type { Track } from "../types";
export const favoriteKey = (id: string, path = "") => {
  const match =
    /^(?:ya_|yandex:)(\d+)(?::\d+)?$/i.exec(path) ||
    /^(?:ya_|yandex:)(\d+)(?::\d+)?$/i.exec(String(id));
  return match ? "ya_" + match[1] : String(id);
};
export const keyFor = (t: Track) => favoriteKey(t.id, t.filePath);
export function uniqueFavorites(tracks: Track[]) {
  const keys = new Set<string>();
  return tracks.filter((t) => {
    const k = keyFor(t);
    if (keys.has(k)) return false;
    keys.add(k);
    return true;
  });
}
