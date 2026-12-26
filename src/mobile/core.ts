import { create } from "zustand";
import { persist } from "zustand/middleware";
import { invoke } from "@tauri-apps/api/core";
import type { Track } from "../types";
import { usePlayerStore as player } from "../store/usePlayerStore";
import { useCollectionStore as library } from "../store/useCollectionStore";
import { useCacheStore as cache } from "../store/useCacheStore";
import { useAuthStore as auth } from "../store/useAuthStore";
import { generateWaveTracks } from "../services/WaveRecommendationService";
export { player, library, cache, auth };
export type { Track };
export type Group = {
  personId?: string;
  name: string;
  tracks: Track[];
  coverUrl?: string;
  id?: string;
  artist?: boolean;
  remote?: string;
};
export type Route =
  | "Друзья"
  | "Поиск друзей"
  | "Главная"
  | "Коллекция"
  | "Поиск"
  | "Настройки"
  | "Профиль"
  | "Кэш"
  | "Статистика"
  | "Плеер"
  | "Вид"
  | "Кастомизация"
  | "Админка"
  | "Импорт"
  | "Регистрация"
  | "Аккаунт"
  | Group;
export type Sheet =
  | "Аудиофайлы"
  | "Список друзей"
  | "Трек"
  | "Добавить"
  | "Очередь"
  | "Текст"
  | "Стиль"
  | "Ползунок" | "Кнопка воспроизведения"
  | "Новый пресет"
  | "Звук"
  | "Создать"
  | "Сортировка"
  | "Действия"
  | "Изображение"
  | "Загрузка"
  | "Выбор"
  | "Поделиться"
  | "Микс"
  | null;
type State = {
  stack: Route[];
  full: boolean;
  lyrics: boolean;
  compact: boolean;
  sheet: Sheet;
  target?: Track;
  message: string;
  editing: boolean;
  query: string;
  category: string;
  shareText: string;
};
export const ui = create<State>(() => ({
  stack: ["Главная"],
  full: false,
  lyrics: false,
  compact: false,
  sheet: null,
  message: "",
  editing: false,
  query: "",
  category: "Всё",
  shareText: "",
}));
export const set = ui.setState;
export function go(route: Route, root = false) {
  set((s) => ({
    stack: root ? [route] : [...s.stack, route],
    sheet: null,
    full: false,
    lyrics: false,
    editing: false,
    compact: false,
  }));
}
export function back() {
  const s = ui.getState();
  if (s.sheet) set({ sheet: s.sheet === "Новый пресет" ? "Звук" : s.sheet === "Стиль" ? "Текст" : null });
  else if (s.lyrics) set({ lyrics: false });
  else if (s.full) set({ full: false });
  else if (s.editing) set({ editing: false });
  else
    set({
      stack: s.stack.length > 1 ? s.stack.slice(0, -1) : ["Главная"],
      compact: false,
    });
}
let timer = 0;
export function toast(message: string) {
  set({ message });
  clearTimeout(timer);
  timer = window.setTimeout(() => set({ message: "" }), 3000);
}
export async function run(
  fn: () => Promise<unknown>,
  msg = "Не удалось выполнить действие",
) {
  try {
    await fn();
  } catch {
    toast(msg);
  }
}
export async function share(text: string) {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast("Скопировано");
  } catch {
    set({ shareText: text, sheet: "Поделиться" });
  }
}
export const prefs = create(
  persist(
    () => ({
      theme: "AMOLED",
      mode: "Тёмная",
      font: "Системный",
      size: 16,
      alpha: 15,
      motion: true,
      slots: {} as Record<string, string>,
      fallback: {} as Record<string, boolean>,
      images: [] as string[],
      presets: [] as {
        slots: Record<string, string>;
        fallback: Record<string, boolean>;
        theme: string;
        name: string;
      }[],
      auto: false,
      mobile: false,
      limit: 0,
      words: true,
      offset: 0,
      scale: 23,
      style: "Обычный",
      animation: "Обычная",
      seekStyle: "Плавный", playShape: "Круг",
      recent: [] as string[],
      follow: [] as Group[],
      grid: true,
      random: false,
      nav: "Плавающие",
      source: true,
    }),
    { name: "aura-mobile-ui-v2" },
  ),
);
export const change = prefs.setState;
export function art(t?: Track) {
  return t?.customCoverPath || t?.originalCoverUrl || "";
}
export const unique = (ts: Track[]) =>
  Array.from(new Map(ts.map((t) => [t.filePath || t.id, t])).values());
export const time = (v: number) =>
  Math.floor((v || 0) / 60) +
  ":" +
  String(Math.floor((v || 0) % 60)).padStart(2, "0");
export function count(n: number) {
  return (
    n +
    " " +
    ({ one: "трек", few: "трека", many: "треков" } as Record<string, string>)[
      new Intl.PluralRules("ru").select(n)
    ]
  );
}
export function shuffle<T>(list: T[]) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function play(
  ts: Track[],
  i = 0,
  title = "Плейлист",
  coverUrl?: string,
) {
  if (!ts[i]) return toast("Нет треков");
  const p = player.getState();
  if (p.isShuffle) p.toggleShuffle();
  p.playContext(ts, i, {
    title,
    coverUrl: coverUrl || art(ts[0]),
    type: title === "Моя волна" ? "wave" : "playlist",
  });
}
export function enqueue(ts: Track[], next = false) {
  const p = player.getState();
  if (p.currentTrackIndex < 0) play(ts, 0, "Очередь");
  else if (next) {
    const q = p.queue.slice();
    q.splice(p.currentTrackIndex + 1, 0, ...ts);
    if (p.isShuffle) p.toggleShuffle();
    p.setQueue(q);
  } else p.addTracks(ts);
  toast(next ? "Играть следующим" : "Добавлено в очередь");
}
export async function api(path: string) {
  const token = localStorage.getItem("yandex_access_token") || "";
  const data = JSON.parse(
    await invoke<string>("yandex_api_request", {
      url: "https://api.music.yandex.net/" + path,
      token,
    }),
  );
  if (!data.result) throw Error();
  return data.result;
}
export const cover = (x: any) => {
  const u =
    x?.coverUri || x?.cover?.uri || x?.ogImage || x?.albums?.[0]?.coverUri;
  return u
    ? "https://" + u.replace(/^https?:\/\//, "").replace("%%", "600x600")
    : "";
};
export const mapTrack = (x: any): Track => ({
  id: "ya_" + x.id,
  title: x.title,
  artist: x.artists?.map((a: any) => a.name).join(", ") || "Неизвестный артист",
  album: x.albums?.[0]?.title || "",
  duration: (x.durationMs || 0) / 1000,
  filePath: "yandex:" + x.id,
  originalCoverUrl: cover(x),
  artistImage: cover(x.artists?.[0]),
  customCoverPath: null,
});
export const search = (q: string, type = "all") =>
  api("search?type=" + type + "&text=" + encodeURIComponent(q) + "&page=0");
export function group(x: any, kind = "album"): Group {
  return {
    name: x.name || x.title,
    tracks: [],
    artist: kind === "artist",
    coverUrl: cover(x),
    remote:
      kind === "artist"
        ? String(x.id)
        : kind === "album"
          ? "albums/" + x.id + "/with-tracks"
          : "users/" + (x.owner?.uid || x.uid) + "/playlists/" + x.kind,
  };
}
export function artist(t: Track) {
  go({
    name: t.artist.split(",")[0],
    artist: true,
    tracks: [t],
    coverUrl: art(t),
  });
}
export async function similar(t: Track): Promise<Track[]> {
  if (!/^yandex:\d+/.test(t.filePath))
    return (await search(t.artist, "track")).tracks.results.map(mapTrack);
  return (
    await api("tracks/" + t.filePath.slice(7) + "/similar")
  ).similarTracks.map(mapTrack);
}
export function wave(seed?: Track) {
  set({ sheet: null });
  toast("Собираю волну…");
  run(async () => {
    const tracks = seed
      ? [seed, ...(await similar(seed))]
      : (await generateWaveTracks()).tracks;
    if (!tracks.length) throw Error();
    play(tracks, 0, seed ? "Волна по треку" : "Моя волна", art(seed));
    set({ message: "" });
  }, "Волна недоступна. Проверь подключение к Яндекс Музыке");
}
export async function saveAudio(ts: Track[], silent = false) {
  let n = 0;
  for (const t of ts) {
    try {
      const c = cache.getState();
      if (!t.filePath?.startsWith('device:') && !c.isCached(t.id)) {
        const limit = prefs.getState().limit;
        if (limit && (await c.getCacheStats()).total_bytes >= limit * 1024 ** 3)
          break;
        if (!(await c.cacheTrack(t))) continue;
      }
      n++;
    } catch {
      continue;
    }
  }
  if (!silent) toast("В кэше " + n + " из " + ts.length);
}
export function newList(
  ts: Track[] = [],
  name = "Без названия",
  coverUrl?: string,
) {
  const l = library.getState();
  let title = name.trim() || "Без названия",
    i = 2;
  while (l.playlists.some((p) => p.name === title)) title = name + " " + i++;
  l.createPlaylist(title, ts, coverUrl);
  toast("Создан плейлист «" + title + "»");
}
