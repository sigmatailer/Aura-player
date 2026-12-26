import { useEffect } from "react";
import { create } from "zustand";
import { Plus, Music2, Folder } from "lucide-react";
import { parseBlob } from "music-metadata-browser";
import { deviceTracks, storeAudio, deleteAudio } from "../services/localAudio";
import { back, library, prefs, set, toast, unique, type Track } from "./core";
import "./downloads.css";

const imports = create(() => ({ busy: false, ready: false }));
let restore: Promise<void> | undefined;
function initialize() {
  return (restore ??= deviceTracks()
    .then((tracks) => {
      library.setState((s) => ({
        downloadedTracks: unique([
          ...s.downloadedTracks.filter(
            (t) => !t.filePath.startsWith("device:"),
          ),
          ...tracks.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)),
        ]),
      }));
    })
    .catch(() => {
      restore = undefined;
      toast("Не удалось открыть файлы на устройстве");
    })
    .finally(() => imports.setState({ ready: true })));
}
export function useDeviceLibrary() {
  useEffect(() => {
    void initialize();
  }, []);
}
export async function removeImport(t: Track) {
  if (!t.filePath.startsWith("device:")) return;
  try {
    await deleteAudio(t);
    library.setState((s) => ({
      downloadedTracks: s.downloadedTracks.filter((x) => x.id !== t.id),
    }));
    toast("Копия удалена из Aura");
  } catch {
    toast("Не удалось удалить копию");
  }
}
async function duration(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const a = document.createElement("audio");
      const timer = setTimeout(() => finish(0), 10000);
      function finish(n: number) {
        clearTimeout(timer);
        a.onloadedmetadata = a.onerror = null;
        a.removeAttribute("src");
        resolve(n);
      }
      a.preload = "metadata";
      a.onloadedmetadata = () => finish(a.duration);
      a.onerror = () => finish(0);
      a.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
const audioFile = /\.(mp3|m4a|flac|aac|ogg|opus|wav|webm|aif|aiff|alac)$/i;
async function add(files: File[]) {
  if (imports.getState().busy || !files.length) return;
  imports.setState({ busy: true });
  let added = 0,
    duplicates = 0,
    failed = 0;
  try {
    await initialize();
    const seen = new Set(library.getState().downloadedTracks.map((t) => t.id));
    const batch: Track[] = [];
    const flush = () => {
      if (batch.length) {
        const items = batch.splice(0).reverse();
        library.setState((s) => ({
          downloadedTracks: [...items, ...s.downloadedTracks],
        }));
      }
    };
    for (const file of files) {
      if (!file.type.startsWith("audio/") && !audioFile.test(file.name))
        continue;
      try {
        const id =
          "import_" + file.size + "_" + file.lastModified + "_" + file.name;
        if (seen.has(id)) {
          duplicates++;
          continue;
        }
        const meta = await parseBlob(file, { skipCovers: true }).catch(
          () => null,
        );
        const seconds = meta?.format.duration || (await duration(file));
        if (!Number.isFinite(seconds) || seconds <= 0) {
          failed++;
          continue;
        }
        const track: Track = {
          id,
          filePath: "device:" + id,
          title: meta?.common.title || file.name.replace(/\.[^.]+$/, ""),
          artist: meta?.common.artist || "Unknown Artist",
          album: meta?.common.album || "",
          duration: seconds,
          addedAt: Date.now(),
          originalCoverUrl: null,
          customCoverPath: null,
        };
        await storeAudio(track, file);
        seen.add(id);
        added++;
        batch.push(track);
        if (added === 1 || batch.length >= 20) flush();
      } catch {
        failed++;
      }
    }
    flush();
    toast(
      (added
        ? "Добавлено " + added
        : duplicates
          ? "Уже в скачанных"
          : failed
            ? "Не удалось добавить аудио"
            : "Аудиофайлы не найдены") +
        (failed && added ? " · ошибок " + failed : ""),
    );
  } finally {
    imports.setState({ busy: false });
  }
}
function pick(folder: boolean) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  if (folder) {
    if (!("webkitdirectory" in input)) {
      toast("Выбор папки недоступен. Выбери несколько треков");
      return;
    }
    input.webkitdirectory = true;
  } else input.accept = "audio/*,.mp3,.m4a,.flac,.wav,.ogg,.opus,.aac";
  input.onchange = () => {
    const files = Array.from(input.files || []);
    if (files.length) {
      back();
      void add(files);
    }
  };
  input.click();
}
export function ImportAudio() {
  return (
    <div className="panel import-panel">
      <button className="item" onClick={() => pick(false)}>
        <Music2 />
        <span>
          Трек<small>Выбрать аудиофайлы на устройстве</small>
        </span>
      </button>
      <button className="item" onClick={() => pick(true)}>
        <Folder />
        <span>
          Папка с треками<small>Выбрать папку с аудиофайлами</small>
        </span>
      </button>
    </div>
  );
}
export function AddAudio({ empty = false }: { empty?: boolean }) {
  const busy = imports((s) => s.busy);
  return (
    <button
      className={empty ? "primary wide add-audio" : "circle"}
      disabled={busy}
      aria-label="Добавить аудио"
      onClick={() => set({ sheet: "Аудиофайлы" })}
    >
      <Plus />
      {empty && (busy ? "Добавление…" : "Добавить")}
    </button>
  );
}
export function EmptyDownloads() {
  const auto = prefs((s) => s.auto);
  const { ready, busy } = imports();
  return (
    <div className="empty-downloads">
      <div className="ghost-tracks" aria-hidden="true">
        {[74, 58, 85, 66, 79].map((n) => (
          <div key={n}>
            <i />
            <span style={{ width: n + "%" }} />
            <b />
          </div>
        ))}
      </div>
      <strong>
        {!ready ? "Загрузка…" : busy ? "Добавление…" : "Пока ничего не скачано"}
      </strong>
      <small>
        {auto ? "Треки сохраняются сами, пока играют." : "Автокэш выключен."}{" "}
        Свои файлы можно добавить кнопкой ниже.
      </small>
      <AddAudio empty />
    </div>
  );
}
