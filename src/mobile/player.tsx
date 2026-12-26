import { useCallback } from "react";
import { ImportAudio, removeImport } from "./Downloads";
import { PlayerOptions, SeekArt, shapeName } from "./PlayerSettings";
import { useDismiss, dismissTap } from "./useDismiss";
import { PinButton } from "./social";
import { audioService } from "../services/AudioService";
import { useEffect, useRef, useState } from "react";
import {
  Heart,
  Plus,
  ChevronDown,
  ChevronRight,
  CloudDownload,
  Share2,
  Shuffle,
  Repeat,
  Repeat1,
  SkipForward,
  SkipBack,
  MoreVertical,
  SlidersHorizontal,
  Type,
  ListEnd,
  ListPlus,
  Check,
  AudioLines,
} from "lucide-react";
import { Sound, NewPreset } from "./Sound";
import {
  api,
  search,
  cover,
  art,
  artist,
  back,
  cache,
  change,
  enqueue,
  library,
  newList,
  player,
  prefs,
  saveAudio,
  set,
  share,
  time,
  ui,
  wave,
  type Track,
} from "./core";
import { Art, cached, Row, Rows, Tabs, Toggle } from "./common";
import { Create } from "./library";
import { MediaSheet, useSlots } from "./looks";

const styles = [
  "Обычный",
  "Свечение",
  "Караоке",
  "Размытие",
  "Масштаб",
  "Кино",
  "Сдвиг",
];
const anim = [
  "Обычная",
  "Фейд",
  "Размытие",
  "Переворот",
  "Отскок",
  "Волна",
  "Всплытие",
  "Дрейф",
  "Глубина",
];
type Line = { at: number; text: string };
function parse(text: string): Line[] {
  return text
    .split(/\r?\n/)
    .flatMap((x) => {
      const stamps = [...x.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const content = x.replace(/\[.*?\]/g, "").trim();
      return !content
        ? []
        : stamps.length
          ? stamps.map((m) => ({ at: +m[1] * 60 + +m[2], text: content }))
          : [{ at: -1, text: content }];
    })
    .sort((a, b) => a.at - b.at);
}
function Karaoke({
  text,
  duration,
  elapsed,
}: {
  text: string;
  duration: number;
  elapsed: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const running = player((s) => s.isPlaying),
    sound = player((s) => s.sound);
  const rate =
    sound.mode === "Своя"
      ? sound.custom
      : sound.mode === "Speed"
        ? 1.5
        : sound.mode === "Slowed"
          ? 0.5
          : 1;
  useEffect(() => {
    const start = performance.now(),
      offset = elapsed - player.getState().progress;
    let frame = 0;
    const words = Array.from(ref.current!.children) as HTMLElement[];
    const length = words.reduce((n, node) => n + node.textContent!.length, 0);
    function draw() {
      const time = audioService.lyricTime;
      const now =
        time !== undefined
          ? time + offset
          : elapsed +
            (running
              ? Math.min(0.45, (performance.now() - start) / 1000) * rate
              : 0);
      let remaining = length * Math.min(1, now / Math.max(0.1, duration));
      for (const node of words) {
        const size = node.textContent!.length;
        const x = 100 * (1 - Math.max(0, Math.min(1, remaining / size))) + "%";
        if (node.style.backgroundPositionX !== x)
          node.style.backgroundPositionX = x;
        remaining -= size;
      }
      if (running && now < duration && performance.now() - start < 450)
        frame = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(frame);
  }, [elapsed, duration, text, running, rate]);
  return (
    <span ref={ref}>
      {text.split(/(\s+)/).map((w, j) =>
        j % 2 ? (
          w
        ) : (
          <span className="word" key={j}>
            {w}
          </span>
        ),
      )}
    </span>
  );
}
function Lyrics({ t }: { t: Track }) {
  const [lines, load] = useState<Line[]>(),
    p = prefs(),
    progress = player((s) => s.progress) + p.offset / 1000;
  const ref = useRef<HTMLDivElement>(null),
    timer = useRef(0),
    held = useRef(false);
  useEffect(() => {
    let alive = true;
    async function read() {
      try {
        const list = await (
          await cached(
            "https://lrclib.net/api/search?q=" +
              encodeURIComponent(t.artist + " " + t.title),
            "lyrics",
          )
        ).json();
        const match =
          list
            .filter((x: any) => x.syncedLyrics)
            .sort(
              (a: any, b: any) =>
                Math.abs(a.duration - t.duration) -
                Math.abs(b.duration - t.duration),
            )[0] || list[0];
        if (match?.syncedLyrics || match?.plainLyrics)
          return parse(match.syncedLyrics || match.plainLyrics);
      } catch {}
      const data = await api("tracks/" + t.filePath.slice(7) + "/supplement");
      return parse(data.lyrics?.syncLyrics || data.lyrics?.fullLyrics || "");
    }
    read()
      .catch(() => [])
      .then((x) => {
        if (alive) load(x);
      });
    return () => {
      alive = false;
      clearTimeout(timer.current);
    };
  }, [t.id]);
  const active =
    lines?.reduce((a, l, i) => (l.at >= 0 && progress >= l.at ? i : a), -1) ??
    -1;
  useEffect(() => {
    const node = ref.current?.children[active] as HTMLElement;
    if (node)
      ref.current?.scrollTo({
        top: node.offsetTop - ref.current.clientHeight * 0.42,
        behavior: p.motion ? "smooth" : "instant",
      });
  }, [active, p.scale, p.motion]);
  return (
    <div
      ref={ref}
      className="lyrics"
      style={{ fontSize: p.scale }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={() => {
        held.current = false;
        timer.current = window.setTimeout(() => {
          held.current = true;
          set({ sheet: "Текст" });
        }, 520);
      }}
      onPointerCancel={() => clearTimeout(timer.current)}
      onPointerUp={() => clearTimeout(timer.current)}
    >
      {!lines?.length ? (
        <small>{lines ? "Текст не найден" : "Загружаю текст…"}</small>
      ) : (
        lines.map(({ at, text }, i) => {
          const d = active < 0 ? 0 : Math.abs(active - i),
            current = i === active,
            karaoke =
              p.style === "Караоке" || (p.style === "Обычный" && p.words),
            duration =
              (lines[i + 1]?.at ?? Math.min(t.duration || at + 6, at + 6)) - at;
          return (
            <div
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.currentTarget.click();
                }
              }}
              onMouseDown={(e) => e.preventDefault()}
              key={i}
              style={{
                opacity: !d
                  ? 1
                  : p.style === "Размытие"
                    ? Math.max(0.2, 0.87 - d * 0.152)
                    : p.style === "Свечение"
                      ? Math.max(0.16, 0.44 - d * 0.05)
                      : Math.max(0.18, 0.54 - d * 0.065),
                filter:
                  p.style === "Размытие" && d && d < 7
                    ? "blur(" + Math.min(5, d * 1.35) + "px)"
                    : "none",
                textShadow:
                  current && p.style === "Свечение"
                    ? "0 0 15px #ffffff99,0 0 36px #ffffff55"
                    : "none",
                transform: current
                  ? (
                      {
                        Масштаб: "scale(1.09)",
                        Кино: "scale(1.04)",
                        Свечение: "scale(1.02)",
                        Сдвиг: "translateX(12px)",
                      } as Record<string, string>
                    )[p.style]
                  : "none",
                animation: current
                  ? "line" + anim.indexOf(p.animation) + " .5s ease"
                  : "",
              }}
              onClick={(e) => {
                e.currentTarget.blur();
                window.getSelection()?.removeAllRanges();
                if (!held.current && at >= 0)
                  player
                    .getState()
                    .setProgress(Math.max(0, at - p.offset / 1000));
              }}
            >
              {karaoke && current ? (
                <Karaoke
                  text={text}
                  duration={duration}
                  elapsed={progress - at}
                />
              ) : (
                text
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
function LyricConfig() {
  const p = prefs(),
    sheet = ui((s) => s.sheet);
  return sheet === "Стиль" ? (
    <>
      <p>Стиль текста</p>
      <Tabs items={styles} value={p.style} on={(style) => change({ style })} />
      <p>Анимация</p>
      <Tabs
        items={anim}
        value={p.animation}
        on={(animation) => change({ animation })}
      />
      <button className="wide" onClick={back}>
        Назад
      </button>
    </>
  ) : (
    <>
      <Tabs
        items={["По словам", "По строкам"]}
        value={p.words ? "По словам" : "По строкам"}
        on={(x) => change({ words: x === "По словам" })}
      />
      <label className="item panel">
        Размер
        <input
          type="range"
          min="16"
          max="36"
          value={p.scale}
          onChange={(e) => change({ scale: +e.target.value })}
        />
        {p.scale}
      </label>
      <button className="item" onClick={() => set({ sheet: "Стиль" })}>
        <span className="grow">
          Стиль и анимация
          <small>
            {p.style}, {p.animation}
          </small>
        </span>
        <ChevronRight />
      </button>
      <label className="item panel">
        Смещение
        <input
          type="range"
          min="-5000"
          max="5000"
          step="100"
          value={p.offset}
          onChange={(e) => change({ offset: +e.target.value })}
        />
        {p.offset} мс
      </label>
    </>
  );
}
export function Mini({ t }: { t: Track }) {
  const pos = player((s) => s.progress);
  return (
    <div className="mini pill">
      <div className="mini-meter">
        <div
          className="fill"
          style={{
            transform:
              "scaleX(" +
              Math.min(
                1,
                pos / (audioService.mediaDuration || t.duration || 1),
              ) +
              ")",
          }}
        />
      </div>
      <button className="grow track" onClick={() => set({ full: true })}>
        <Art round url={art(t)} />
        <span className="grow cut">
          {t.title}
          <small>{t.artist}</small>
        </span>
      </button>
      <button
        className="add"
        aria-label="Добавить"
        onClick={() => set({ sheet: "Добавить", target: t })}
      >
        <Plus />
      </button>
      <Toggle />
    </div>
  );
}
function ArtistPhoto({ t }: { t: Track }) {
  const [src, show] = useState(t.artistImage);
  useEffect(() => {
    let alive = true;
    const name = t.artist.split(",")[0].trim();
    if (!t.artistImage && name)
      search(name, "artist")
        .then((x) => {
          if (alive)
            show(
              cover(
                x.artists?.results?.find(
                  (a: any) => a.name?.toLowerCase() === name.toLowerCase(),
                ),
              ),
            );
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [t.artist, t.artistImage]);
  return <Art round url={src} icon={t.artist[0]} />;
}
function LiveProgress({
  style,
  progress,
  duration,
  playing,
}: {
  style: string;
  progress: number;
  duration: number;
  playing: boolean;
}) {
  const motion = prefs((s) => s.motion);
  const covered = ui((s) => !!s.sheet);
  const clock = useCallback(() => {
    const time = audioService.lyricTime;
    return time === undefined || !duration ? undefined : time / duration;
  }, [duration]);
  return (
    <SeekArt
      style={style}
      progress={progress / (duration || 1)}
      playing={playing && motion && !covered}
      clock={clock}
    />
  );
}

function Timeline({
  t,
  upcoming,
  shuffle,
  seekStyle,
  skin,
}: {
  t: Track;
  upcoming?: Track;
  shuffle: boolean;
  seekStyle: string;
  skin?: string;
}) {
  const progress = player((s) => s.progress),
    playing = player((s) => s.isPlaying);
  return (
    <div>
      <div className="seek custom-seek">
        <LiveProgress
          key={t.id}
          style={seekStyle}
          duration={audioService.mediaDuration || t.duration}
          progress={progress}
          playing={playing}
        />
        <input
          aria-label="Позиция"
          type="range"
          min="0"
          max={audioService.mediaDuration || t.duration || 1}
          step=".1"
          value={progress}
          onChange={(e) => player.getState().setProgress(+e.target.value)}
        />
        {skin && <img className="seek-skin" src={skin} alt="" />}
      </div>
      <div className="bar">
        <small className="grow">{time(progress)}</small>
        <button className="next-up" onClick={() => set({ sheet: "Очередь" })}>
          {upcoming && <Art url={art(upcoming)} />}
          <span className="cut">
            Далее
            {upcoming
              ? ": " + upcoming.title
              : shuffle
                ? " · Вперемешку"
                : " · Очередь"}
          </span>
        </button>
        <small className="grow">
          {time(audioService.mediaDuration || t.duration)}
        </small>
      </div>
    </div>
  );
}
export function Full({ t }: { t: Track }) {
  const p = {
      playbackContext: player((s) => s.playbackContext),
      queue: player((s) => s.queue),
      currentTrackIndex: player((s) => s.currentTrackIndex),
      repeatMode: player((s) => s.repeatMode),
      isShuffle: player((s) => s.isShuffle),
      nextTrack: player((s) => s.nextTrack),
      prevTrack: player((s) => s.prevTrack),
      toggleShuffle: player((s) => s.toggleShuffle),
      toggleRepeat: player((s) => s.toggleRepeat),
    },
    l = library(),
    ctx = p.playbackContext,
    lyrics = ui((s) => s.lyrics),
    { fallback, playShape, seekStyle } = prefs(),
    slots = useSlots();
  const timer = useRef(0),
    held = useRef(false);
  const picture = (key: string) =>
    slots[key] && (!fallback[key] || !art(t)) ? slots[key] : art(t);
  const liked = l.isLiked(t.id);
  const next = () => p.nextTrack();
  const upcoming =
    p.repeatMode === "one"
      ? t
      : p.isShuffle
        ? undefined
        : p.queue[p.currentTrackIndex + 1] ||
          (p.repeatMode === "all" ? p.queue[0] : undefined);
  const dismiss = useDismiss(
    () => set({ full: false, lyrics: false }),
    (dx) => (dx < 0 ? next() : p.prevTrack()),
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="full" {...dismiss}>
      <div
        className="blur"
        style={{ backgroundImage: 'url("' + picture("Фон плеера") + '")' }}
      />
      <div className="bar">
        <button
          aria-label="Свернуть"
          className="circle clear"
          onClick={(e) => (lyrics ? back() : dismissTap(e, back))}
        >
          <ChevronDown />
        </button>
        <button
          className="pill source"
          onClick={() => set({ sheet: "Очередь" })}
        >
          <Art url={lyrics ? art(t) : ctx?.coverUrl || art(t)} />
          <span className="cut">
            {lyrics ? t.title : ctx?.title || "Очередь"}
            {lyrics && <small>{t.artist}</small>}
          </span>
          {!lyrics && <b>{p.queue.length}</b>}
        </button>
        <button
          className="circle clear"
          aria-label="Меню"
          onClick={() =>
            set(lyrics ? { sheet: "Текст" } : { sheet: "Трек", target: t })
          }
        >
          <MoreVertical />
        </button>
      </div>
      {lyrics ? (
        <Lyrics key={t.id} t={t} />
      ) : (
        <>
          <div className="cover" key={t.id}>
            <Art large url={picture("Обложка")} />
          </div>
          <div className="now">
            <h2 className="cut">{t.title}</h2>
            <button onClick={() => artist(t)}>
              <ArtistPhoto key={t.id} t={t} />
              <span className="cut">{t.artist}</span>
            </button>
          </div>
          <Timeline
            t={t}
            upcoming={upcoming}
            shuffle={p.isShuffle}
            seekStyle={seekStyle}
            skin={
              !fallback["Ползунок"] || !art(t) ? slots["Ползунок"] : undefined
            }
          />
          <div className="transport pill" data-shape={shapeName(playShape)}>
            <button
              aria-label="Повтор"
              className={p.repeatMode === "off" ? "muted" : ""}
              onClick={p.toggleRepeat}
            >
              {p.repeatMode === "one" ? <Repeat1 /> : <Repeat />}
            </button>
            <button aria-label="Предыдущий" onClick={() => p.prevTrack()}>
              <SkipBack fill="currentColor" />
            </button>
            <Toggle big />
            <button aria-label="Следующий" onClick={next}>
              <SkipForward fill="currentColor" />
            </button>
            <button
              aria-label="Перемешать"
              className={p.isShuffle ? "" : "muted"}
              onClick={p.toggleShuffle}
            >
              <Shuffle />
            </button>
          </div>
          <div className="bar tools">
            <div className="pill">
              <button
                className="circle"
                aria-label="Добавить"
                onClick={() => set({ sheet: "Добавить", target: t })}
              >
                <Plus />
              </button>
              <button
                className="circle"
                aria-label="Любимые"
                onClick={() => l.toggleLike(t)}
              >
                <Heart fill={liked ? "currentColor" : "none"} />
              </button>
            </div>
            <span className="grow" />
            <div className="pill">
              <button
                className="circle"
                aria-label="Текст"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={() => {
                  held.current = false;
                  timer.current = window.setTimeout(() => {
                    held.current = true;
                    set({ sheet: "Текст" });
                  }, 500);
                }}
                onPointerUp={() => clearTimeout(timer.current)}
                onPointerCancel={() => clearTimeout(timer.current)}
                onClick={() => {
                  if (!held.current) set({ lyrics: true });
                }}
              >
                <Type />
              </button>
              <button
                className="circle"
                aria-label="Звук"
                onClick={() => set({ sheet: "Звук" })}
              >
                <SlidersHorizontal />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
function TrackMenu({ t }: { t: Track }) {
  const l = library(),
    liked = l.isLiked(t.id),
    saved = cache((s) => s.cachedTracks[t.id]),
    current = player((s) => s.queue[s.currentTrackIndex]?.id === t.id);
  return (
    <>
      <div
        className="menuart"
        style={{
          backgroundImage:
            'linear-gradient(transparent,var(--bg)),url("' + art(t) + '")',
        }}
      >
        <h2>{t.title}</h2>
        <small>{t.artist}</small>
      </div>
      <div className="pill actions">
        <button
          className="grow"
          aria-label="Любимые"
          onClick={() => l.toggleLike(t)}
        >
          <Heart fill={liked ? "currentColor" : "none"} />
        </button>
        <button
          className="grow"
          aria-label="Добавить"
          onClick={() => set({ sheet: "Добавить" })}
        >
          <Plus />
        </button>
        <button
          className="grow"
          aria-label="Поделиться"
          onClick={() =>
            share(
              t.artist +
                " — " +
                t.title +
                (t.filePath.startsWith("yandex:")
                  ? " https://music.yandex.ru/track/" + t.filePath.slice(7)
                  : ""),
            )
          }
        >
          <Share2 />
        </button>
      </div>
      {!current && (
        <>
          <button
            className="item"
            onClick={() => {
              enqueue([t], true);
              back();
            }}
          >
            <ListPlus />
            Следующим
          </button>
          <button
            className="item"
            onClick={() => {
              enqueue([t]);
              back();
            }}
          >
            <ListEnd />В очередь
          </button>
        </>
      )}
      <button className="item" onClick={() => wave(t)}>
        <AudioLines />
        Волна по треку
      </button>
      <PinButton t={t} />
      <button className="item" onClick={() => artist(t)}>
        <ArtistPhoto key={t.id} t={t} />
        Перейти к артисту<small className="grow cut">{t.artist}</small>
      </button>
      {t.filePath?.startsWith("device:") ? (
        <button
          className="item danger"
          onClick={() => {
            if (
              window.confirm(
                "Удалить копию из Aura? Исходный файл останется на устройстве.",
              )
            ) {
              back();
              void removeImport(t);
            }
          }}
        >
          Удалить из скачанных
        </button>
      ) : (
        <button
          className="item"
          disabled={!!saved}
          onClick={() => {
            saveAudio([t]);
            back();
          }}
        >
          {saved ? <Check /> : <CloudDownload />}
          {saved ? "Скачано" : "Скачать"}
        </button>
      )}
    </>
  );
}
function Add({ t }: { t: Track }) {
  const l = library();
  return (
    <div className="panel">
      <button className="item" onClick={() => l.toggleLike(t)}>
        <Heart fill={l.isLiked(t.id) ? "currentColor" : "none"} />
        Любимые
      </button>
      <button className="item" onClick={() => newList([t])}>
        <Plus />
        Создать
      </button>
      {l.playlists
        .slice()
        .reverse()
        .map((g) => {
          const added = g.tracks.some((x) => x.id === t.id);
          return (
            <button
              className="item"
              key={g.id}
              onClick={() =>
                added
                  ? l.removeTrackFromPlaylist(g.id, t.id)
                  : l.addTrackToPlaylist(g.id, t)
              }
            >
              <Art url={g.coverUrl || art(g.tracks[0])} />
              <span className="grow">
                {g.name}
                <small>{g.tracks.length} тр.</small>
              </span>
              {added && <Check />}
            </button>
          );
        })}
    </div>
  );
}
export function Sheets() {
  const { sheet, target, shareText } = ui(),
    queue = player((s) => s.queue),
    i = player((s) => s.currentTrackIndex),
    dismiss = useDismiss(back, undefined, sheet);
  if (
    !sheet ||
    sheet === "Список друзей" ||
    sheet === "Сортировка" ||
    sheet === "Действия"
  )
    return null;
  return (
    <div className="overlay" onClick={(e) => dismissTap(e, back)}>
      <section
        role="dialog"
        aria-label={sheet}
        className="sheet"
        key={sheet}
        onClick={(e) => e.stopPropagation()}
        {...dismiss}
      >
        {sheet === "Очередь" && queue[i] && (
          <>
            <h2>Сейчас играет</h2>
            <Row t={queue[i]} on={back} />
            <h2>Далее</h2>
            <Rows
              ts={queue.slice(i + 1)}
              title="Очередь"
              on={(j) => {
                player.getState().playTrack(i + j + 1);
                back();
              }}
            />
          </>
        )}
        {sheet === "Трек" && target && <TrackMenu t={target} />}
        {sheet === "Добавить" && target && <Add t={target} />}
        {sheet === "Создать" && <Create />}
        {sheet === "Аудиофайлы" && <ImportAudio />}
        {sheet === "Звук" && <Sound />}
        {sheet === "Новый пресет" && <NewPreset />}
        {(sheet === "Ползунок" || sheet === "Кнопка воспроизведения") && (
          <PlayerOptions kind={sheet} />
        )}
        {(sheet === "Текст" || sheet === "Стиль") && <LyricConfig />}
        {sheet === "Поделиться" && (
          <textarea
            readOnly
            value={shareText}
            onFocus={(e) => e.target.select()}
          />
        )}
        {(sheet === "Изображение" ||
          sheet === "Загрузка" ||
          sheet === "Выбор") && <MediaSheet />}
      </section>
    </div>
  );
}
