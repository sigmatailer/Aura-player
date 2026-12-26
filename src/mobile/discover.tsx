import { art } from "./core";
import { AvatarFrame } from "../components/decor/Decor";
import { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  History,
  X,
  User,
  Plus,
  ListVideo,
  Check,
  ChevronLeft,
} from "lucide-react";
import {
  api,
  auth,
  back,
  change,
  cover,
  enqueue,
  go,
  group,
  library,
  mapTrack,
  play,
  player,
  prefs,
  search,
  set,
  similar,
  toast,
  ui,
  unique,
  wave,
  type Group,
  type Track,
} from "./core";
import { Art, Field, Rows, Shelf, Tabs } from "./common";
import { useEvents } from "./events";
import { totalsFromEvents } from "../utils/listeningTotals";

export function Dots({ seed = 0 }: { seed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null),
    enabled = prefs((s) => s.motion),
    covered = ui((s) => s.full || !!s.sheet),
    motion = enabled && !covered;
  useEffect(() => {
    const c = ref.current!,
      ctx = c.getContext("2d")!;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, visible = false;
    let w=0,h=0,color="";
    const measure=()=>{
      w=c.clientWidth;
      h=c.clientHeight;
      color=getComputedStyle(c).color;
    };
    measure();
    const draw = (ms: number) => {
      if (!visible || document.hidden) return;
      if (!seed && motion && !reduced.matches) frame = requestAnimationFrame(draw);

      const d = Math.min(devicePixelRatio, 1.5),
        gap = seed ? 4 : 5.6;
      if (!w || !h) return;
      if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
        c.width = Math.round(w * d);
        c.height = Math.round(h * d);
      }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      const t = seed ? seed * 2 : ms / 1850;
      ctx.beginPath();
      for (let j = 0; j < h / gap; j++) {
        const y = (j * gap) / h,
          edge = Math.pow(Math.max(0, Math.sin(y * Math.PI)), 0.72),
          phase = Math.sin(y * 5 - t) + t;
        for (let i = 0; i < w / gap; i++) {
          const x = (i * gap) / w,
            u = 6 * x + phase,
            v = 5 * y + Math.cos(5 * x + t * 0.5);
          const shape =
            Math.sin(u + v * 0.65) +
            0.72 * Math.cos(v * 1.7 - t) +
            0.54 * Math.sin(u * 1.6 - v * 1.1 + t);

          const r =
            gap *
            0.48 *
            edge *
            Math.min(1, 0.08 + Math.pow(Math.abs(shape) * 0.62, 1.58));
          const a = (i + 0.5) * gap + Math.sin(v + t) * 1.3,
            b = (j + 0.5) * gap + Math.sin(u - t * 0.5) * 1.7;
          if (r > 0.23) {
            ctx.moveTo(a + r, b);
            ctx.arc(a, b, r, 0, Math.PI * 2);
          }
        }
      }
      ctx.fill();
    };
    const redraw=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(draw);
    };
    reduced.addEventListener("change",redraw);
    document.addEventListener("visibilitychange",redraw);
    const theme=new MutationObserver(()=>{measure();redraw()});
    theme.observe(document.documentElement,{attributes:true,attributeFilter:["style","class"]});
    const obs = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      redraw();
    });
    obs.observe(c);
    const resize = new ResizeObserver(() => {
      measure();
      redraw();
    });
    resize.observe(c);
    return () => {
      document.removeEventListener("visibilitychange",redraw);
      reduced.removeEventListener("change",redraw);
      theme.disconnect();
      obs.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [seed, motion]);
  return <canvas aria-hidden ref={ref} />;
}
export function Home() {
  const user = auth((s) => s.user),
    history = player((s) => s.history),
    liked = library((s) => s.likedTracks),
    lists = library((s) => s.playlists);
  const live = player(
    (s) => s.playbackContext?.title === "Моя волна" && s.isPlaying,
  );
  const ts = unique([...history, ...liked]),
    seed = ts[0];
  const [rec, update] = useState<Track[]>([]),
    [albums, release] = useState<Group[]>([]),
    [page, jump] = useState(0);
  const rows = useEvents();
  const chart = Object.values(totalsFromEvents(rows).perTrack)
    .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds)
    .filter((x) => x.plays)
    .flatMap(
      (x) =>
        ts.find(
          (t) =>
            t.id === x.trackId ||
            (t.title === x.title && t.artist === x.artist),
        ) || [],
    )
    .slice(0, 10);
  useEffect(() => {
    let alive = true;
    if (seed) {
      similar(seed)
        .then((x) => {
          if (alive) update(x);
        })
        .catch(() => {});
      search(seed.artist.split(",")[0], "album")
        .then((x) => {
          if (alive)
            release(
              (x.albums?.results || [])
                .sort((a: any, b: any) => b.year - a.year)
                .map((a: any) => group(a)),
            );
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [seed?.id]);
  const covers = [
    ...new Set(
      [...rec, ...ts, ...lists.flatMap((l) => l.tracks)]
        .map((t) => art(t))
        .filter(Boolean),
    ),
  ];
  const hour = new Date().getHours(),
    I = live ? Pause : Play;
  return (
    <>
      <button
        className="avatar"
        aria-label="Профиль"
        onClick={() => go(user ? "Друзья" : "Аккаунт")}
      >
        <Art round url={user?.avatar} icon={user?.name?.[0] || <User />} />
        <AvatarFrame size={40} decor={user?.decor?.frame} />
      </button>
      <button
        className="hero"
        onClick={() => (live ? player.getState().togglePlayPause() : wave())}
      >
        <Dots />
        <div className="bar">
          <span className="grow">
            <h1>
              {hour < 6
                ? "Тихие ритмы ночи"
                : hour < 12
                  ? "Музыка для бодрого утра"
                  : hour < 18
                    ? "В ритме твоего дня"
                    : "Мягкие ритмы для вечера"}
            </h1>
            <small>Моя волна</small>
          </span>
          <span className="primary circle big">
            <I fill="currentColor" />
          </span>
        </div>
      </button>
      <div className="rail mixes">
        {["Для вас", "Волна по треку"].map((name, i) => (
          <button
            key={name}
            onClick={() =>
              i
                ? seed
                  ? wave(seed)
                  : go("Поиск", true)
                : rec.length
                  ? play(rec, 0, name)
                  : wave()
            }
          >
            <div className="mosaic">
              {covers.length ? (
                (i
                  ? [...new Set([art(seed), ...covers].filter(Boolean))].slice(
                      0,
                      2,
                    )
                  : covers.slice(0, 4)
                ).map((url) => <Art key={url} url={url} />)
              ) : (
                <Dots seed={i + 1} />
              )}
            </div>
            <strong>{name}</strong>
            <small>
              {i
                ? seed?.artist || "Выбрать трек"
                : [...new Set((rec.length ? rec : ts).map((t) => t.artist))]
                    .slice(0, 3)
                    .join(", ") || "На основе прослушиваний"}
            </small>
          </button>
        ))}
      </div>
      {history.length > 0 && (
        <>
          <h2>Недавнее</h2>
          <div
            className="rail pages"
            onScroll={(e) =>
              jump(
                Math.round(
                  e.currentTarget.scrollLeft / e.currentTarget.clientWidth,
                ),
              )
            }
          >
            {Array.from(
              { length: Math.min(4, Math.ceil(history.length / 4)) },
              (_, i) => (
                <div key={i}>
                  <Rows ts={history.slice(i * 4, i * 4 + 4)} title="Недавнее" />
                </div>
              ),
            )}
          </div>
          <center>
            {history
              .slice(0, 16)
              .filter((_, i) => !(i % 4))
              .map((t, i) => (
                <i key={t.id} className={page === i ? "on" : ""} />
              ))}
          </center>
        </>
      )}
      <Shelf title="Релизы" groups={albums} />
      <Shelf title="Плейлисты" groups={lists} />
      {rec.length > 0 && (
        <>
          <h2>Похоже на «{seed?.title}»</h2>
          <Rows ts={rec.slice(0, 4)} title="Для вас" />
        </>
      )}
      <h2>Чарты</h2>
      {chart.length ? (
        <Rows title="Личный топ" ts={unique(chart)} rank />
      ) : (
        <small>Здесь появится твой топ после прослушивания музыки</small>
      )}
    </>
  );
}
export function Find() {
  const q = ui((s) => s.query),
    cat = ui((s) => s.category),
    recent = prefs((s) => s.recent);
  const [data, show] = useState<any>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(false),
    [focus, focusOn] = useState(true);
  const l = library(),
    history = player((s) => s.history);
  const matches = (s: string) =>
    s.toLowerCase().includes(q.trim().toLowerCase());
  const local = unique([
    ...l.likedTracks,
    ...history,
    ...l.downloadedTracks,
    ...l.playlists.flatMap((g) => g.tracks),
  ]).filter((t) => matches(t.title + " " + t.artist));
  function remember(v = q) {
    if (v.trim()) {
      change({
        recent: [v.trim(), ...recent.filter((x) => x.toLowerCase() !== v.trim().toLowerCase())].slice(
          0,
          20,
        ),
      });
      set({ query: v });
      focusOn(false);
    }
  }
  useEffect(() => {
    show(null);
    fail(false);
    wait(!!q.trim());
    if (!q.trim()) return;
    let alive = true;
    const id = setTimeout(
      () =>
        search(q.trim())
          .then((x) => {
            if (alive) show(x);
          })
          .catch(() => {
            if (alive) fail(true);
          })
          .finally(() => {
            if (alive) wait(false);
          }),
      330,
    );
    return () => {
      clearTimeout(id);
      alive = false;
    };
  }, [q]);
  const tracks = unique([
    ...(data?.tracks?.results || []).map(mapTrack),
    ...local,
  ]);
  const sections: [string, Group[]][] = [
    [
      "Артисты",
      (data?.artists?.results || []).map((x: any) => group(x, "artist")),
    ],
    ["Альбомы", (data?.albums?.results || []).map((x: any) => group(x))],
    [
      "Плейлисты",
      [
        ...l.playlists.filter((p) => matches(p.name)),
        ...(data?.playlists?.results || []).map((x: any) =>
          group(x, "playlist"),
        ),
      ],
    ],
  ];
  const all = cat === "Всё";
  const suggestions = recent.filter((x) => matches(x) && x !== q);
  return (
    <>
      <div className="sticky" onFocus={() => focusOn(true)}>
        <div className="bar">
          <Field
            value={q}
            on={(v) => {
              set({ query: v });
              focusOn(true);
            }}
            submit={() => remember()}
          />
        </div>
        <Tabs
          items={["Всё", "Треки", "Альбомы", "Артисты", "Плейлисты"]}
          value={cat}
          on={(category) => set({ category })}
        />
      </div>
      {!q.trim() ? (
        <>
          <div className="query-title">
            <small className="grow">Недавнее</small>
            <button onClick={() => change({ recent: [] })}>Очистить</button>
          </div>
          {recent.map((x) => (
            <div className="query-row" key={x}>
              <button className="grow" onClick={() => remember(x)}>
                <History />
                <span>{x}</span>
              </button>
              <button
                aria-label="Удалить запрос"
                onClick={() =>
                  change({ recent: recent.filter((y) => y !== x) })
                }
              >
                <X />
              </button>
            </div>
          ))}
        </>
      ) : (
        <>
          {focus &&
            suggestions.slice(0, 3).map((x) => (
              <button className="item" key={x} onClick={() => remember(x)}>
                <History />
                {x}
              </button>
            ))}
          {busy && <small>Ищу…</small>}
          {error && (
            <button className="item" onClick={() => go("Аккаунт")}>
              Каталог недоступен · Подключить Яндекс Музыку
            </button>
          )}
          <div onClickCapture={() => remember()}>
            {(all || cat === "Треки") && !!tracks.length && (
              <>
                <h2>Треки</h2>
                <Rows ts={all ? tracks.slice(0, 4) : tracks} title="Поиск" />
              </>
            )}
            {sections.map(([name, groups]) =>
              all ? (
                <Shelf key={name} title={name} groups={groups} />
              ) : cat === name ? (
                <div key={name} className="grid">
                  <Shelf title={name} groups={groups} />
                </div>
              ) : null,
            )}
            {!busy &&
              !(all || cat === "Треки" ? tracks.length : 0) &&
              !sections.some(([k, v]) => (all || cat === k) && v.length) && (
                <small>Ничего не найдено</small>
              )}
          </div>
        </>
      )}
    </>
  );
}
export function Artist({ g }: { g: Group }) {
  const [info, update] = useState<any>(),
    [offset, move] = useState(0),
    [more, expand] = useState(false);
  const follow = prefs((s) => s.follow),
    history = player((s) => s.history),
    liked = library((s) => s.likedTracks);
  useEffect(() => {
    let alive = true;
    async function load() {
      const id =
        g.remote || (await search(g.name, "artist")).artists.results[0].id;
      const data = await api("artists/" + id + "/brief-info");
      if (alive) update(data);
    }
    load().catch(() => toast("Показаны треки из коллекции"));
    const m = document.querySelector("main")!,
      scroll = () => move(Math.min(350, m.scrollTop));
    m.addEventListener("scroll", scroll);
    return () => {
      alive = false;
      m.removeEventListener("scroll", scroll);
    };
  }, [g]);
  const a = info?.artist,
    name = a?.name || g.name,
    pic = cover(a) || g.coverUrl;
  const tracks = unique([
    ...(info?.popularTracks || []).map(mapTrack),
    ...g.tracks,
    ...[...history, ...liked].filter((t) => t.artist.includes(name)),
  ]);
  const follows = follow.some((x) => x.name === name);
  const start = () => play(tracks, 0, name, pic);
  const feats = unique([
    ...(info?.alsoTracks || []).map(mapTrack),
    ...tracks.filter((t) => t.artist.includes(",")),
  ]);
  return (
    <>
      <div className="bar sticky over">
        <button className="circle" aria-label="Назад" onClick={back}>
          <ChevronLeft />
        </button>
        <span className="grow" />
        {offset > 280 && (
          <button className="circle" onClick={start}>
            <Play fill="currentColor" />
          </button>
        )}
      </div>
      <div className="banner">
        <div
          style={{
            backgroundImage: 'url("' + pic + '")',
            transform: "translateY(" + offset * 0.35 + "px)",
          }}
        />
        <h1>{name}</h1>
        {a?.likes && (
          <small>{Number(a.likes).toLocaleString("ru")} подписчиков</small>
        )}
      </div>
      <div className="bar">
        <button className="primary pill grow" onClick={start}>
          <Play fill="currentColor" />
          Слушать
        </button>
        <button
          className="circle"
          aria-label="В очередь"
          onClick={() => enqueue(tracks)}
        >
          <ListVideo />
        </button>
        <button
          className="pill"
          onClick={() =>
            change({
              follow: follows
                ? follow.filter((x) => x.name !== name)
                : [...follow, { ...g, name, coverUrl: pic }],
            })
          }
        >
          {follows ? <Check /> : <Plus />}
          {follows ? "Вы подписаны" : "Подписаться"}
        </button>
      </div>
      <h2 onClick={() => expand(!more)}>Популярное ›</h2>
      <Rows
        ts={more ? tracks : tracks.slice(0, 6)}
        title={name}
        on={(i) => play(tracks, i, name, pic)}
      />
      <Shelf
        title="Альбомы"
        groups={(info?.albums || []).map((x: any) => group(x))}
      />
      {!!feats.length && (
        <>
          <h2>Фиты</h2>
          <Rows title={name} ts={feats} />
        </>
      )}
      <Shelf
        title="Похожие"
        groups={(info?.similarArtists || []).map((x: any) =>
          group(x, "artist"),
        )}
      />
    </>
  );
}
