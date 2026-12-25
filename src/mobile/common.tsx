import { profileUrl } from "../utils/profileUrl";
import { ProfileMedia } from "../components/ProfileMedia";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Music2,
  MoreVertical,
  ChevronLeft,
  AudioLines,
  Play,
  Pause,
  Search,
  X,
} from "lucide-react";
import {
  art,
  back,
  go,
  play,
  player,
  set,
  time,
  type Group,
  type Track,
  api,
  mapTrack,
  toast,
} from "./core";

export async function cached(url: string, kind = "covers") {
  const box = await window.caches?.open("aura-" + kind).catch(() => null);
  const found = await box?.match(url);
  if (found) return found;
  const r = await fetch(url);
  if (!r.ok) throw Error();
  if (box) await box.put(url, r.clone()).catch(() => {});
  return r;
}
export function Art({
  url,
  round = false,
  icon = <Music2 />,
  large = false,
}: {
  url?: string | null;
  round?: boolean;
  icon?: ReactNode;
  large?: boolean;
}) {
  if(url) url=profileUrl(url);
  const [src, show] = useState("");
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    show("");
    if (!url || /^(data:video)|\.(mp4|webm|mov)(\?|$)/i.test(url)) return;
    if (!/^https:\/\//.test(url) || !window.caches) {
      show(url);
      return;
    }
    let closed = false,
      obj = "";
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return;
        observer.disconnect();
        cached(url)
          .then((r) => r.blob())
          .then((blob) => {
            if (!closed) show((obj = URL.createObjectURL(blob)));
          })
          .catch(() => {
            if (!closed) show(url);
          });
      },
      { rootMargin: "160px" },
    );
    observer.observe(ref.current!);
    return () => {
      closed = true;
      observer.disconnect();
      if (obj) URL.revokeObjectURL(obj);
    };
  }, [url]);
  return (
    <span
      ref={ref}
      className={"art " + (round ? "round " : "") + (large ? "large" : "")}
    >
      {url && /^(data:video)|\.(mp4|webm|mov)(\?|$)/i.test(url) ? (
        <ProfileMedia src={url} className="art-video" />
      ) : src ? (
        <img src={src} alt="" draggable={false} onError={() => show("")} />
      ) : (
        icon
      )}
    </span>
  );
}
export function Header({ title }: { title: string }) {
  return (
    <div className="bar sticky">
      <button className="circle" aria-label="Назад" onClick={back}>
        <ChevronLeft />
      </button>
      <strong className="pill grow">{title}</strong>
    </div>
  );
}
export function Tabs({
  items,
  value,
  on,
}: {
  items: string[];
  value: string;
  on: (v: string) => void;
}) {
  return (
    <div className="tabs rail">
      {items.map((x) => (
        <button
          type="button"
          key={x}
          className={value === x ? "primary" : ""}
          onClick={(e) => {
            on(x);
            e.currentTarget.scrollIntoView({
              block: "nearest",
              inline: "nearest",
              behavior: "smooth",
            });
          }}
        >
          {x}
        </button>
      ))}
    </div>
  );
}
export function Field({
  value,
  on,
  close,
  submit,
  placeholder = "Поиск",
}: {
  value: string;
  on: (v: string) => void;
  close?: () => void;
  submit?: () => void;
  placeholder?: string;
}) {
  return (
    <form
      className="bar grow"
      onSubmit={(e) => {
        e.preventDefault();
        submit?.();
        (document.activeElement as HTMLElement)?.blur();
      }}
    >
      <label className="pill grow">
        <Search />
        <input
          autoFocus
          enterKeyHint="search"
          value={value}
          placeholder={placeholder}
          onChange={(e) => on(e.target.value)}
        />
        {value && (
          <button type="button" aria-label="Очистить" onClick={() => on("")}>
            <X />
          </button>
        )}
      </label>
      {close && (
        <button
          type="button"
          className="circle"
          aria-label="Закрыть"
          onClick={close}
        >
          <X />
        </button>
      )}
    </form>
  );
}
export function Toggle({ big = false }: { big?: boolean }) {
  const playing = player((s) => s.isPlaying),
    I = playing ? Pause : Play;
  return (
    <button
      aria-label={playing ? "Пауза" : "Играть"}
      className={big ? "primary circle big" : ""}
      onClick={() => player.getState().togglePlayPause()}
    >
      {big ? <svg viewBox="0 0 32 32" fill="currentColor" stroke="none" aria-hidden="true">
        {playing ? <><rect x="5" y="4" width="9" height="24" rx="2.4"/><rect x="18" y="4" width="9" height="24" rx="2.4"/></> : <path d="M5 6Q5 1 10 3L28 13Q32 16 28 19L10 29Q5 31 5 26Z"/>}
      </svg> : <I fill="currentColor" />}
    </button>
  );
}
export function Row({
  t,
  on,
  end,
  rank,
}: {
  t: Track;
  on: () => void;
  end?: ReactNode;
  rank?: number;
}) {
  const active = player(
    (p) => p.queue[p.currentTrackIndex]?.id === t.id && p.isPlaying,
  );
  return (
    <div className="row">
      {rank && <small>{rank}</small>}
      <button className="track grow" onClick={on}>
        <Art url={art(t)} />
        <span className="grow cut">
          {t.title}
          <small>{t.artist}</small>
        </span>
      </button>
      {end ?? (
        <>
          <span className="duration">
            {active ? <AudioLines size={16} /> : time(t.duration)}
          </span>
          <button
            aria-label={"Меню " + t.title}
            onClick={() => set({ sheet: "Трек", target: t })}
          >
            <MoreVertical size={18} />
          </button>
        </>
      )}
    </div>
  );
}
export function Rows({
  ts,
  title,
  rank = false,
  on,
}: {
  ts: Track[];
  title: string;
  rank?: boolean;
  on?: (i: number) => void;
}) {
  return (
    <>
      {ts.map((t, i) => (
        <Row
          key={t.id + i}
          t={t}
          rank={rank ? i + 1 : undefined}
          on={() => (on ? on(i) : play(ts, i, title))}
        />
      ))}
    </>
  );
}
export function Card({
  g,
  icon,
  sub,
}: {
  g: Group;
  icon?: ReactNode;
  sub?: string;
}) {
  return (
    <button
      className={"card " + (g.artist ? "artist" : "")}
      onClick={() => go(g)}
    >
      <Art
        large
        round={g.artist}
        url={g.coverUrl || art(g.tracks[0])}
        icon={icon}
      />
      <span className="cut">
        {g.name}
        <small>{sub || (g.artist ? "Артист" : g.tracks[0]?.artist)}</small>
      </span>
    </button>
  );
}
export function Shelf({ title, groups }: { title: string; groups: Group[] }) {
  return groups.length ? (
    <>
      <h2>{title}</h2>
      <div className="rail">
        {groups.map((g, i) => (
          <Card key={g.name + i} g={g} />
        ))}
      </div>
    </>
  ) : null;
}
export function useRemote(g: Group) {
  const [ts, update] = useState(g.tracks),
    [busy, wait] = useState(!!g.remote && !g.artist);
  useEffect(() => {
    let alive = true;
    if (g.remote && !g.artist)
      api(g.remote)
        .then((data) => {
          const list =
            data.volumes?.flat() ||
            data.tracks?.map((t: any) => t.track).filter(Boolean) ||
            [];
          if (alive) update(list.map(mapTrack));
        })
        .catch(() => toast("Не удалось открыть подборку"))
        .finally(() => wait(false));
    return () => {
      alive = false;
    };
  }, [g]);
  return { ts, busy };
}
