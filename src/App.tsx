import { useDeviceLibrary } from "./mobile/Downloads";
import { useSwipeBack } from "./mobile/useSwipeBack";
import { PlayerSettings } from "./mobile/PlayerSettings";
import { Friends, FindPeople, Person } from "./mobile/social";
import { memo, useState } from "react";
import { Welcome } from "./mobile/welcome";
import { auth } from "./mobile/core";
import { useMobileSync } from "./mobile/events";
import "./decor.css";
import { useEffect, useLayoutEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { useSettingsStore } from "./store/usePlayerStore";
import {
  NavHomeIcon,
  NavCollectionIcon,
  NavSearchIcon,
  NavSettingsIcon,
} from "./components/NavIcons";
import {
  back,
  go,
  player,
  prefs,
  saveAudio,
  set,
  toast,
  ui,
  type Route,
} from "./mobile/core";
import { Full, Mini, Sheets } from "./mobile/player";
import { Home, Find, Artist } from "./mobile/discover";
import { Collection, ImportList, Playlist } from "./mobile/library";
import { Account, Admin, Profile, Settings, Storage } from "./mobile/settings";
import { Look, Customize, useAppearance } from "./mobile/looks";
import { Stats } from "./mobile/stats";

const tabs = ["Главная", "Коллекция", "Поиск", "Настройки"] as const;
const icons = [NavHomeIcon, NavCollectionIcon, NavSearchIcon, NavSettingsIcon];
const pages = {
  Друзья: Friends,
  "Поиск друзей": FindPeople,
  Главная: Home,
  Коллекция: Collection,
  Поиск: Find,
  Настройки: Settings,
  Профиль: Profile,
  Аккаунт: Account,
  Регистрация: () => <Account initialRegister />,
  Админка: Admin,
  Кэш: Storage,
  Статистика: Stats,
  Плеер: PlayerSettings,
  Вид: Look,
  Кастомизация: Customize,
  Импорт: ImportList,
};
const Screen = memo(function Screen({ route }: { route: Route }) {
  if (typeof route === "object")
    return route.personId ? (
      <Person id={route.personId} />
    ) : route.artist ? (
      <Artist g={route} />
    ) : (
      <Playlist g={route} />
    );
  const View = pages[route];
  return <View />;
});
export default function App() {
  useAppearance();
  useMobileSync();
  const user = auth((s) => s.user);
  const [guest, enter] = useState(localStorage.getItem("aura-guest") === "1");
  const { stack, compact, editing, full, sheet, message } = ui(),
    depth = stack.length - 1,
    route = stack[depth],
    tab = route === "Друзья" ? 0 : tabs.findIndex((x) => x === route);
  const t = player((s) => s.queue[s.currentTrackIndex]),
    playing = player((s) => s.isPlaying),
    p = prefs();
  const previous = useRef(0),
    main = useRef<HTMLElement>(null),
    positions = useRef<number[]>([]);
  useDeviceLibrary();
  useSwipeBack(main,stack,!!(full || sheet || editing));
  useLayoutEffect(() => {
    const node = main.current!;
    node.scrollTop = positions.current[depth] || 0;
    previous.current = node.scrollTop;
    return () => {
      positions.current[depth] = node.scrollTop;
      positions.current.length = depth + 1;
    };
  }, [stack, depth]);
  useEffect(() => {
    const audioError = (e:Event) => toast((e as CustomEvent<string>).detail);
    window.addEventListener("aura-audio-error",audioError);
    window.addEventListener("aura-audio-notice",audioError);
    const failure = listen<string>("yandex-error", (e) => {
      window.dispatchEvent(new Event("aura-ya-end"));
      toast(e.payload);
    }).catch(() => undefined);
    const off = listen<string>("yandex-token", (e) => {
      window.dispatchEvent(new Event("aura-ya-end"));
      useSettingsStore.getState().setYandexToken(e.payload);
      toast("Яндекс Музыка подключена");
    }).catch(() => undefined);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") back();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("aura-audio-error",audioError);
      window.removeEventListener("aura-audio-notice",audioError);
      failure.then((fn) => fn?.());
      off.then((fn) => fn?.());
      window.removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    if (!p.auto || !t || !playing) return;
    const connection = (
      navigator as Navigator & { connection?: { type?: string } }
    ).connection;
    if (!p.mobile && !["wifi", "ethernet"].includes(connection?.type || ""))
      return;
    const id = setTimeout(() => saveAudio([t], true), 3000);
    return () => clearTimeout(id);
  }, [p.auto, p.mobile, t?.id, playing]);
  const welcome = !user && !guest && depth === 0;
  const active = Math.max(
    0,
    tabs.findIndex((x) => x === stack[0]),
  );
  const pinned =
    typeof route === "object" &&
    (route.personId || route.artist ||
      route.id ||
      route.remote?.includes("/playlists/"));
  const shrink = compact && !pinned && p.nav === "Плавающие" && !!t;
  const nav = (i: number, side = false) => {
    const Icon = icons[i];
    return (
      <button
        key={i}
        aria-hidden={(side && !shrink) || undefined}
        tabIndex={side && !shrink ? -1 : 0}
        aria-label={tabs[i]}
        aria-current={tab === i ? "page" : undefined}
        onClick={() => {
          if (shrink && i === active) set({ compact: false });
          else if (route !== "Друзья" && tab === i) {
            main.current?.scrollTo({ top: 0, behavior: "smooth" });
            set({ compact: false });
          } else go(tabs[i], true);
        }}
      >
        <Icon active={active === i} />
      </button>
    );
  };
  return (
    <>
      <main
        ref={main}
        className={full || sheet ? "locked" : ""}
        onScroll={(e) => {
          if (pinned) return;
          const el = e.currentTarget;
          const y = Math.max(
            0,
            Math.min(el.scrollTop, el.scrollHeight - el.clientHeight),
          );
          // Track the last turning point so elastic scrolling cannot flip the dock.
          previous.current = compact
            ? Math.max(previous.current, y)
            : Math.min(previous.current, y);
          if (
            compact
              ? y < 10 || previous.current - y > 32
              : y > 66 && y - previous.current > 24
          ) {
            previous.current = y;
            set({ compact: !compact });
          }
        }}
      >
        <div className="screen" key={depth + String(route)}>
          {welcome ? (
            <Welcome
              guest={() => {
                localStorage.setItem("aura-guest", "1");
                enter(true);
              }}
            />
          ) : (
            <Screen route={route} />
          )}
        </div>
      </main>
      {!welcome &&
        !editing &&
        !sheet &&
        (tab >= 0 || typeof route === "object") && (
          <footer data-tabs={tab >= 0} className={shrink ? "compact" : ""}>
            {!pinned && t && nav(active, true)}
            {t && <Mini t={t} />}
            {!pinned && t && nav(active === 2 ? 0 : 2, true)}
            {tab >= 0 && (
              <nav className="pill" aria-hidden={shrink}>
                {tabs.map((_, i) => nav(i))}
              </nav>
            )}
          </footer>
        )}
      {full && t && <Full t={t} />}
      <Sheets />
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  );
}
