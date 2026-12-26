import type { Track } from "../types";

// Keep the device library outside the disposable streaming cache.
function access<T>(
  mode: IDBTransactionMode,
  run: (audio: IDBObjectStore, tracks: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("aura-device-audio", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("audio");
      req.result.createObjectStore("tracks");
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(["audio", "tracks"], mode);
      tx.onabort = () => reject(tx.error);
      try {
        const op = run(tx.objectStore("audio"), tx.objectStore("tracks"));
        tx.oncomplete = () => resolve(op.result);
      } catch (e) {
        tx.abort();
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
export const deviceTracks = (): Promise<Track[]> =>
  access("readonly", (_, tracks) => tracks.getAll());
export const readAudio = (path: string): Promise<Blob | undefined> =>
  access("readonly", (audio) => audio.get(path));
export const storeAudio = (track: Track, file: File) =>
  access("readwrite", (audio, tracks) => {
    audio.put(file.slice(0, file.size, file.type), track.filePath);
    return tracks.put(track, track.id);
  });
export const deleteAudio = (track: Track) =>
  access("readwrite", (audio, tracks) => {
    audio.delete(track.filePath);
    return tracks.delete(track.id);
  });
