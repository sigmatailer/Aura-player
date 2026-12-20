import type PocketBase from "pocketbase";
import type { Track } from "../types";
import { useCollectionStore } from "../store/useCollectionStore";

import { favoriteKey, keyFor, uniqueFavorites } from "../utils/favoriteKey";
// Each key carries only the latest explicit intent. Never infer a new like
// from a stale local copy after another device removed the server record.
export class FavoriteSync {
  failed = false;
  private running?: Promise<void>;
  private again = false;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(
    private client: () => PocketBase,
    private account: () => string | null,
  ) {}
  private pending(uid: string): Map<string, boolean> {
    return new Map(
      JSON.parse(localStorage.getItem("aura_pending_favs_" + uid) || "[]"),
    );
  }
  private save(uid: string, queue: Map<string, boolean>) {
    localStorage.setItem(
      "aura_pending_favs_" + uid,
      JSON.stringify([...queue]),
    );
  }
  change(track: Track, liked: boolean) {
    const uid = this.account();
    if (!uid) return;
    const queue = this.pending(uid);
    queue.set(keyFor(track), liked);
    this.save(uid, queue);
    this.schedule();
  }
  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), 180);
  }
  sync(): Promise<void> {
    this.again = true;
    if (!this.running)
      this.running = Promise.resolve()
        .then(async () => {
          while (this.again) {
            this.again = false;
            const uid = this.account();
            if (uid)
              try {
                await this.pull(uid);
                this.failed = this.pending(uid).size > 0;
              } catch (e) {
                this.failed = true;
                console.warn("Favorites pending", e);
              }
          }
        })
        .finally(() => {
          this.running = undefined;
          if (this.again) this.schedule();
        });
    return this.running;
  }
  private async pull(uid: string) {
    const pb = this.client(),
      api = pb.collection("favorites");
    if (!pb.authStore.isValid) throw Error("Требуется вход в Aura");
    const rows = await api.getFullList({
      filter: pb.filter("user = {:id}", { id: uid }),
      requestKey: null,
    });
    if (this.account() !== uid) return;
    const server = new Map<string, Track>(),
      copies = new Map<string, string[]>();
    for (const r of rows) {
      if (!r.track_id) continue;
      const key = favoriteKey(r.track_id, r.file_path);
      const ids = copies.get(key) || [];
      ids.push(r.id);
      copies.set(key, ids);
      if (!server.has(key))
        server.set(key, {
          id: key,
          title: r.title,
          artist: r.artist,
          album: r.album || "",
          duration: r.duration || 0,
          originalCoverUrl: r.cover_url || null,
          customCoverPath: null,
          filePath: key.startsWith("ya_")
            ? "yandex:" + key.slice(3)
            : r.file_path || "",
        });
    }
    const owner = localStorage.getItem("aura_fav_owner");
    const baseline = "aura_synced_favs_" + uid;
    const local = () =>
      uniqueFavorites(useCollectionStore.getState().likedTracks);
    const queue = this.pending(uid);
    // Import guest likes once on a fresh install only.
    if (!owner && localStorage.getItem(baseline) === null) {
      for (const t of local())
        if (!queue.has(keyFor(t)) && !server.has(keyFor(t)))
          queue.set(keyFor(t), true);
      this.save(uid, queue);
    }
    const lookup = new Map(local().map((t) => [keyFor(t), t]));
    for (const [key, liked] of queue) {
      if (this.account() !== uid) return;
      if (this.pending(uid).get(key) !== liked) continue;
      try {
        if (liked && !server.has(key)) {
          const t = lookup.get(key);
          if (!t) continue;
          await api.create(
            {
              user: uid,
              track_id: key,
              title: t.title,
              artist: t.artist,
              album: t.album || "",
              cover_url: t.originalCoverUrl || "",
              duration: t.duration || 0,
              file_path: t.filePath || "",
            },
            { requestKey: null },
          );
          server.set(key, t);
        } else if (!liked) {
          for (const id of copies.get(key) || []) {
            if (this.account() !== uid) return;
            try {
              await api.delete(id, { requestKey: null });
            } catch (err) {
              if ((err as { status: number }).status !== 404) throw err;
            }
          }
          server.delete(key);
        }
        const current = this.pending(uid);
        if (current.get(key) === liked) {
          current.delete(key);
          this.save(uid, current);
        }
      } catch (e) {
        console.warn("Favorite change queued", e);
      }
    }
    if (this.account() !== uid) return;
    const pending = this.pending(uid);
    const wanted = (key: string) => pending.get(key) ?? server.has(key);
    const merged = uniqueFavorites(
      [...local(), ...server.values()].filter((t) => wanted(keyFor(t))),
    );
    const store = useCollectionStore.getState();
    if (
      merged.length !== store.likedTracks.length ||
      merged.some((t, i) => store.likedTracks[i] !== t)
    )
      store.reorderLikedTracks(merged);
    localStorage.setItem(baseline, JSON.stringify([...server.keys()]));
    localStorage.setItem("aura_fav_owner", uid);
  }
}
