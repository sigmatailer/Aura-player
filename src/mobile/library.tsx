import { AddAudio, EmptyDownloads } from "./Downloads";
import { Download, Filter } from "lucide-react";
import { useDismiss, dismissTap } from "./useDismiss";
import { run } from "./core";
import { ImagePlus } from "lucide-react";
import { pickImage } from "../utils/mediaPicker";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Plus,
  Search,
  Check,
  X,
  Heart,
  ListMusic,
  Play,
  Shuffle,
  CloudDownload,
  ChevronLeft,
  MoreVertical,
  ListFilter,
  Trash2,
  Menu,
  ListChecks,
  ListEnd,
  ArrowDownUp,
  LayoutGrid,
  List,
  Link2,
  Import,
  Music2,
} from "lucide-react";
import {
  art,
  back,
  cache,
  change,
  count,
  enqueue,
  go,
  library,
  mapTrack,
  newList,
  play,
  player,
  prefs,
  saveAudio,
  search,
  set,
  shuffle,
  toast,
  ui,
  unique,
  type Group,
  type Track,
} from "./core";
import { Art, Card, Field, Row, Rows, useRemote } from "./common";

const sorts = [
  "По умолчанию",
  "Название",
  "Исполнитель",
  "Длительность",
  "Дата добавления",
];
export function Collection() {
  const l = library(),
    history = player((s) => s.history),
    cached = cache((s) => s.cachedTracks);
  const { grid, follow } = prefs();
  const [tab, choose] = useState("Плейлисты"),
    [q, query] = useState(""),
    [looking, look] = useState(false),
    [az, sort] = useState(false);
  const all = unique([
    ...l.likedTracks,
    ...l.downloadedTracks,
    ...l.playlists.flatMap((p) => p.tracks),
    ...history,
  ]);
  const groups = (artist: boolean) => {
    const out = new Map<string, Group>();
    for (const t of all) {
      const name = artist ? t.artist : t.album;
      if (!name || name === "Yandex Music") continue;
      const key = artist ? name : name + t.artist;
      if (!out.has(key)) out.set(key, { name, artist, tracks: [] });
      out.get(key)!.tracks.push(t);
    }
    if (artist) for (const g of follow) out.set(g.name, g);
    return [...out.values()];
  };
  const lists: Group[] = [
    { id: "liked", name: "Любимые", tracks: l.likedTracks },
    {
      id: "cache",
      name: "Скачанные",
      tracks: unique([
        ...l.downloadedTracks,
        ...Object.values(cached).flatMap((x) => (x.track ? [x.track] : [])),
        ...all.filter((t) => cached[t.id]),
      ]),
    },
    ...l.playlists,
  ];
  const tabs = ["Все", "Плейлисты", "Альбомы", "Исполнители"];
  const result = (
    tab === "Все"
      ? [...lists, ...groups(false), ...groups(true)]
      : tab === "Плейлисты"
        ? lists
        : groups(tab === "Исполнители")
  ).filter((x) => x.name.toLowerCase().includes(q.toLowerCase()));
  if (az) result.sort((a, b) => a.name.localeCompare(b.name, "ru"));
  return (
    <>
      <div className="sticky">
        <div className="bar">
          {looking ? (
            <Field
              value={q}
              on={query}
              close={() => {
                look(false);
                query("");
              }}
            />
          ) : (
            <>
              <div className="pill">
                <button
                  aria-label="Вид коллекции"
                  onClick={() => change({ grid: !grid })}
                >
                  {grid ? <List /> : <LayoutGrid />}
                </button>
                <button
                  aria-label="По алфавиту"
                  className={az ? "accent" : ""}
                  onClick={() => sort(!az)}
                >
                  <ArrowDownUp />
                </button>
              </div>
              <span className="grow" />
              <button
                className="circle"
                aria-label="Поиск в коллекции"
                onClick={() => look(true)}
              >
                <Search />
              </button>
              <button
                className="circle"
                aria-label="Создать плейлист"
                onClick={() => set({ sheet: "Создать" })}
              >
                <Plus />
              </button>
            </>
          )}
        </div>
        <div className="rail headings">
          {tabs.map((x) => (
            <button
              key={x}
              className={tab === x ? "" : "muted"}
              onClick={() => choose(x)}
            >
              {x}
            </button>
          ))}
        </div>
      </div>
      <div
        key={tab}
        className={grid ? "grid collection-items" : "list collection-items"}
      >
        {result.map((g, i) =>
          g.id === "liked" || g.id === "cache" ? (
            <button className="card" key={g.id} onClick={() => go(g)}>
              <span className="art large special">
                {g.id === "liked" ? (
                  <Heart fill="currentColor" />
                ) : (
                  <Download />
                )}
              </span>
              <span>
                {g.name}
                <small>{count(g.tracks.length)}</small>
              </span>
            </button>
          ) : (
            <Card
              g={g}
              key={i}
              icon={<ListMusic size={44} />}
              sub={g.artist ? "Артист" : count(g.tracks.length)}
            />
          ),
        )}
      </div>
      {!result.length && <small>Пока пусто</small>}
    </>
  );
}
export function Create() {
  const [name, edit] = useState("");
  return (
    <>
      <form
        className="panel item"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) {
            newList([], name);
            back();
          }
        }}
      >
        <ListMusic />
        <input
          placeholder="Название"
          value={name}
          onChange={(e) => edit(e.target.value)}
        />
        {name.trim() && (
          <button aria-label="Создать">
            <Check />
          </button>
        )}
      </form>
      <button className="panel item" onClick={() => go("Импорт")}>
        <Import />
        Импорт
      </button>
    </>
  );
}
export function ImportList() {
  const [list, switchTo] = useState(false),
    [value, type] = useState(""),
    [busy, wait] = useState(""),
    [result, update] = useState<{
      name: string;
      ts: Track[];
      miss: string[];
    }>();
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  async function start() {
    wait("Читаю плейлист…");
    try {
      const input = value.trim();
      if (!list && !/^https?:\/\//i.test(input)) throw Error();
      const data = list
        ? {
            title: "Импорт",
            tracks: input
              .split(/\n/)
              .map((x) => x.trim())
              .filter(Boolean)
              .map((x) => {
                const [artist, ...rest] = x.split(/\s+[-—–]\s+/);
                return { artist, title: rest.join(" - ") };
              }),
          }
        : await invoke<any>("parse_external_playlist", { url: input });
      if (!data.tracks?.length) throw Error();
      const ts: Track[] = [],
        miss: string[] = [];
      for (const x of data.tracks) {
        if (stop.current) return;
        wait(
          "Найдено " +
            ts.length +
            " · проверено " +
            (ts.length + miss.length) +
            " из " +
            data.tracks.length,
        );
        if (x.yandex_id) {
          ts.push({
            id: "ya_" + x.yandex_id,
            filePath: "yandex:" + x.yandex_id,
            title: x.title,
            artist: x.artist,
            album: x.album || "",
            originalCoverUrl: x.cover_url,
            customCoverPath: null,
            duration: x.duration_sec || 0,
          });
          continue;
        }
        try {
          const normal = (v: string) =>
            v
              .toLowerCase()
              .replace(/ё/g, "е")
              .replace(/[^\p{L}\d]/gu, "");
          const matches = (
            await search(x.artist + " " + x.title, "track")
          ).tracks.results.map(mapTrack) as Track[];
          const t = matches.find(
            (t) =>
              normal(t.title) === normal(x.title) &&
              normal(t.artist).includes(normal(x.artist)),
          );
          if (!t) throw Error();
          ts.push(t);
        } catch {
          miss.push(x.artist + " — " + x.title);
        }
      }
      update({ name: data.title || "Импорт", ts: unique(ts), miss });
    } catch {
      toast("Не удалось прочитать плейлист. Проверь ссылку или список");
    } finally {
      wait("");
    }
  }
  return result ? (
    <>
      <h1>{result.name}</h1>
      <p>Найдено · {count(result.ts.length)}</p>
      <button
        className="primary wide"
        disabled={!result.ts.length}
        onClick={() => {
          newList(result.ts, result.name);
          back();
        }}
      >
        Создать плейлист
      </button>
      <button className="wide" onClick={() => update(undefined)}>
        Назад
      </button>
      {result.miss.length > 0 && (
        <details>
          <summary>Не найдено · {result.miss.length}</summary>
          {result.miss.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </details>
      )}
      <Rows ts={result.ts} title={result.name} />
    </>
  ) : (
    <div className="import">
      {!list && (
        <div className="orbit">
          <Music2 />
          <span>Яндекс Музыка</span>
          <span>Spotify</span>
          <span>VK</span>
          <span>YouTube</span>
          <span>Apple Music</span>
        </div>
      )}
      {list ? (
        <>
          <small>Один трек в строке</small>
          <textarea
            autoFocus
            value={value}
            onChange={(e) => type(e.target.value)}
            placeholder="Исполнитель — название"
          />
        </>
      ) : (
        <>
          <label className="item panel">
            <Link2 />
            <input
              value={value}
              onChange={(e) => type(e.target.value)}
              type="url"
              placeholder="Ссылка на плейлист"
            />
          </label>
          <small>Нет ссылки?</small>
          <button
            className="wide"
            onClick={() => {
              switchTo(true);
              type("");
            }}
            disabled={!!busy}
          >
            <List />
            Списком
          </button>
        </>
      )}
      <button
        className="primary wide"
        disabled={!value.trim() || !!busy}
        onClick={start}
      >
        {busy || "Перенести"}
      </button>
      <button
        className="wide"
        onClick={() => {
          if (list && !busy) {
            switchTo(false);
            type("");
          } else back();
        }}
      >
        Назад
      </button>
    </div>
  );
}
export function Playlist({ g }: { g: Group }) {
  const l = library(),
    { ts, busy } = useRemote(g),
    liked = g.id === "liked",
    pl = l.playlists.find((p) => p.id === g.id);
  const cached = cache((s) => s.cachedTracks);
  const downloads = g.id === "cache";
  const base = downloads
    ? unique([
        ...l.downloadedTracks,
        ...Object.values(cached).flatMap((x) => (x.track ? [x.track] : [])),
        ...ts.filter((t) => cached[t.id]),
      ])
    : liked
      ? l.likedTracks
      : pl?.tracks || ts;
  const [confirmDelete, askDelete] = useState(false);
  const [q, query] = useState(""),
    [looking, look] = useState(false),
    [order, sort] = useState(0);
  const edit = ui((s) => s.editing),
    [draft, write] = useState<Track[]>([]),
    [ids, select] = useState<string[]>([]),
    [banner, chooseBanner] = useState(pl?.coverUrl),
    [title, rename] = useState(g.name);
  const original = useRef<Track[]>([]);
  const tracks = base.filter((t) =>
    (t.title + " " + t.artist).toLowerCase().includes(q.toLowerCase()),
  );
  if (order === 4 && g.id === "cache")
    tracks.sort(
      (a, b) =>
        (cached[b.id]?.cachedAt || b.addedAt || 0) -
        (cached[a.id]?.cachedAt || a.addedAt || 0),
    );
  if (order === 4 && g.id !== "cache") {
    if (!liked) tracks.reverse();
    tracks.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  }
  if (order && order < 4)
    tracks.sort((a, b) =>
      order === 3
        ? a.duration - b.duration
        : order === 1
          ? a.title.localeCompare(b.title)
          : a.artist.localeCompare(b.artist),
    );
  const selected = draft.filter((t) => ids.includes(t.id));
  const drag = useRef(-1);
  function save() {
    if (base !== original.current)
      return toast("Плейлист изменился. Открой редактор заново");
    if (liked) {
      for (const t of base) if (!draft.includes(t)) l.toggleLike(t);
      l.reorderLikedTracks(draft);
    } else if (pl)
      l.updatePlaylist(pl.id, {
        coverUrl: banner,
        tracks: draft,
        name: title.trim() || pl.name,
      });
    set({ editing: false });
  }
  const start = (random = false) => {
    set({ sheet: null });
    play(
      random ? shuffle(tracks) : tracks,
      0,
      pl?.name || g.name,
      pl?.coverUrl || g.coverUrl,
    );
  };
  const hero = downloads
    ? undefined
    : pl
      ? edit
        ? banner
        : pl.coverUrl
      : g.coverUrl || (!liked && art(base[0]));
  const sheet = ui((s) => s.sheet);
  const dismiss = useDismiss(back, undefined, sheet);
  return (
    <>
      {pl || hero ? (
        <div
          className="wash playlist-banner"
          style={{
            backgroundImage: hero
              ? 'linear-gradient(transparent 25%,var(--bg)),url("' + hero + '")'
              : undefined,
          }}
        />
      ) : (
        <div className={downloads ? "wash downloads-wash" : "wash"} />
      )}
      <div className="bar sticky over">
        {edit ? (
          <>
            <button className="circle" aria-label="Отменить" onClick={back}>
              <X />
            </button>
            <span className="grow" />
            <button className="circle" aria-label="Сохранить" onClick={save}>
              <Check />
            </button>
          </>
        ) : looking ? (
          <Field
            value={q}
            on={query}
            close={() => {
              look(false);
              query("");
            }}
          />
        ) : (
          <>
            <button className="circle" aria-label="Назад" onClick={back}>
              <ChevronLeft />
            </button>
            <span className="grow" />
            {(!downloads || base.length > 0) && (
              <>
                <button
                  className="circle"
                  aria-label="Найти трек"
                  onClick={() => look(true)}
                >
                  <Search />
                </button>
                <button
                  className="circle"
                  aria-label="Сортировка"
                  onClick={() => set({ sheet: "Сортировка" })}
                >
                  {downloads ? <Filter /> : <ListFilter />}
                </button>
              </>
            )}
            {!downloads && (
              <button
                className="circle"
                aria-label="Действия"
                onClick={() => {
                  askDelete(false);
                  set({ sheet: "Действия" });
                }}
              >
                <MoreVertical />
              </button>
            )}
          </>
        )}
      </div>
      {pl || hero ? (
        <div className="banner-space">
          {edit && (
            <button
              className="circle"
              aria-label="Выбрать обложку"
              onClick={() =>
                run(async () => {
                  const v = await pickImage(1100, 0.8);
                  if (v?.startsWith("data:image/")) chooseBanner(v);
                })
              }
            >
              <ImagePlus />
            </button>
          )}
        </div>
      ) : (
        !edit && (
          <div
            className={
              downloads
                ? "emblem download-icon" + (base.length ? "" : " empty")
                : "emblem"
            }
          >
            {downloads ? (
              <Download />
            ) : liked ? (
              <Heart fill="currentColor" />
            ) : (
              <Art url={g.coverUrl || art(base[0])} icon={<ListMusic />} />
            )}
          </div>
        )
      )}
      {edit && pl ? (
        <input
          className="name"
          value={title}
          onChange={(e) => rename(e.target.value)}
        />
      ) : (
        <h1>{pl?.name || g.name}</h1>
      )}
      {downloads && <small>Ваши скачанные треки</small>}
      {liked && <small>Ваши лайкнутые треки</small>}
      <small>
        {downloads && base.length
          ? base.length + " добавлено"
          : busy
            ? "Загрузка…"
            : count(edit ? draft.length : tracks.length)}
      </small>
      {downloads && !base.length ? (
        <EmptyDownloads />
      ) : !edit ? (
        <>
          <div className="bar actions">
            <button
              className="primary pill grow"
              disabled={!tracks.length}
              onClick={() => start()}
            >
              <Play fill="currentColor" />
              Слушать
            </button>
            {downloads && <AddAudio />}
            <button
              disabled={!tracks.length}
              className="circle"
              aria-label="Перемешать"
              onClick={() => start(true)}
            >
              <Shuffle />
            </button>
            {!downloads && (
              <button
                className="circle"
                aria-label="Кэшировать"
                onClick={() => saveAudio(tracks)}
              >
                <CloudDownload />
              </button>
            )}
          </div>
          {downloads && !tracks.length && <small>Треки не найдены</small>}
          <Rows ts={tracks} title={pl?.name || g.name} />
        </>
      ) : (
        <>
          {draft.map((t, i) => (
            <div key={t.id} data-index={i}>
              <Row
                t={t}
                on={() =>
                  select(
                    ids.includes(t.id)
                      ? ids.filter((x) => x !== t.id)
                      : [...ids, t.id],
                  )
                }
                end={
                  <button
                    style={{ touchAction: "none" }}
                    aria-label="Переместить"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drag.current = i;
                    }}
                    onPointerMove={(e) => {
                      if (drag.current < 0) return;
                      const target = document
                        .elementFromPoint(e.clientX, e.clientY)
                        ?.closest<HTMLElement>("[data-index]");
                      if (!target) return;
                      const j = Number(target.dataset.index);
                      if (j === drag.current) return;
                      const next = draft.slice();
                      next.splice(j, 0, ...next.splice(drag.current, 1));
                      drag.current = j;
                      write(next);
                    }}
                    onPointerUp={() => (drag.current = -1)}
                    onPointerCancel={() => (drag.current = -1)}
                  >
                    {ids.includes(t.id) ? <Check /> : <Menu />}
                  </button>
                }
              />
            </div>
          ))}
          <div className="editbar pill">
            <span className="grow cut">
              {ids.length ? "Выбрано · " + count(ids.length) : "Выберите треки"}
            </span>
            <button
              aria-label="Выбрать все"
              onClick={() =>
                select(
                  ids.length === draft.length ? [] : draft.map((t) => t.id),
                )
              }
            >
              <ListChecks />
            </button>
            <button
              disabled={!ids.length}
              aria-label="В очередь"
              onClick={() => enqueue(selected)}
            >
              <ListEnd />
            </button>
            <button
              disabled={!ids.length}
              aria-label="В любимые"
              onClick={() => {
                selected.forEach((t) => {
                  if (!l.isLiked(t.id)) l.toggleLike(t);
                });
                toast("В любимых");
              }}
            >
              <Heart />
            </button>
            <button
              disabled={!ids.length}
              className="red"
              aria-label="Убрать выбранные"
              onClick={() => {
                write(draft.filter((t) => !ids.includes(t.id)));
                select([]);
                toast("Нажми галочку, чтобы сохранить");
              }}
            >
              <Trash2 />
            </button>
          </div>
        </>
      )}
      {sheet === "Сортировка" && (
        <div className="overlay" onClick={(e) => dismissTap(e, back)}>
          <section {...dismiss} className="sheet">
            <div className="panel">
              {sorts.map((x, i) => (
                <button className="item" key={x} onClick={() => sort(i)}>
                  <ListFilter />
                  <span className="grow">{x}</span>
                  {order === i && <Check />}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
      {sheet === "Действия" && (
        <div className="overlay" onClick={(e) => dismissTap(e, back)}>
          <section
            {...dismiss}
            className="sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{pl?.name || g.name}</h2>
            <small>{count(base.length)}</small>
            {pl && confirmDelete ? (
              <>
                <p>
                  Удалить плейлист из коллекции? Треки в «Любимых» останутся.
                </p>
                <button
                  className="item danger"
                  onClick={() => {
                    l.deletePlaylist(pl.id);
                    set({ sheet: null });
                    back();
                  }}
                >
                  <Trash2 />
                  Удалить
                </button>
                <button className="wide" onClick={() => askDelete(false)}>
                  Отмена
                </button>
              </>
            ) : (
              <>
                <div className="pill actions">
                  <button className="grow" onClick={() => start()}>
                    <Play />
                  </button>
                  <button className="grow" onClick={() => start(true)}>
                    <Shuffle />
                  </button>
                </div>
                {liked || pl ? (
                  <button
                    className="item"
                    onClick={() => {
                      original.current = base;
                      write(base);
                      select([]);
                      chooseBanner(pl?.coverUrl);
                      rename(pl?.name || g.name);
                      set({ sheet: null, editing: true });
                    }}
                  >
                    <ListChecks />
                    Редактировать
                  </button>
                ) : (
                  <button
                    className="item"
                    onClick={() => {
                      newList(tracks, g.name, g.coverUrl);
                      back();
                    }}
                  >
                    <Plus />В коллекцию
                  </button>
                )}
                {pl && (
                  <button
                    className="item danger"
                    onClick={() => askDelete(true)}
                  >
                    <Trash2 />
                    Удалить плейлист
                  </button>
                )}{" "}
              </>
            )}{" "}
          </section>
        </div>
      )}{" "}
    </>
  );
}
