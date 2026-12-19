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
  Главная: Home,
  Коллекция: Collection,
  Поиск: Find,
  Настройки: Settings,
  Профиль: Profile,
  Аккаунт: Account,
  Админка: Admin,
  Кэш: Storage,
  Статистика: Stats,
  Вид: Look,
  Кастомизация: Customize,
  Импорт: ImportList,
};
function Screen({ route }: { route: Route }) {
  if (typeof route === "object")
    return route.artist ? <Artist g={route} /> : <Playlist g={route} />;
  const View = pages[route];
  return <View />;
}
export default function App() {
  useAppearance();
  const { stack, compact, editing, full, sheet, message } = ui(),
    depth = stack.length - 1,
    route = stack[depth],
    tab = tabs.findIndex((x) => x === route);
  const t = player((s) => s.queue[s.currentTrackIndex]),
    playing = player((s) => s.isPlaying),
    p = prefs();
  const previous = useRef(0),
    main = useRef<HTMLElement>(null),
    positions = useRef<number[]>([]);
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
    const off = listen<string>("yandex-token", (e) => {
      useSettingsStore.getState().setYandexToken(e.payload);
      toast("Яндекс Музыка подключена");
    }).catch(() => undefined);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") back();
    };
    window.addEventListener("keydown", key);
    return () => {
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
  const shrink = compact && tab >= 0 && p.nav === "Плавающие" && !!t;
  const nav = (i: number) => {
    const Icon = icons[i];
    return (
      <button
        key={i}
        aria-label={tabs[i]}
        aria-current={tab === i ? "page" : undefined}
        onClick={() => {
          if (tab === i) {
            main.current?.scrollTo({ top: 0, behavior: "smooth" });
            set({ compact: false });
          } else go(tabs[i], true);
        }}
      >
        <Icon active={tab === i} />
      </button>
    );
  };
  return (
    <>
      <main
        ref={main}
        className={full || sheet ? "locked" : ""}
        onScroll={(e) => {
          const y = e.currentTarget.scrollTop;
          if (Math.abs(y - previous.current) > 12 || y < 5) {
            set({ compact: y > 62 && y > previous.current });
            previous.current = y;
          }
        }}
      >
        <div className="screen" key={depth + String(route)}>
          <Screen route={route} />
        </div>
      </main>
      {!editing && !sheet && (tab >= 0 || typeof route === "object") && (
        <footer className={shrink ? "compact" : ""}>
          {shrink && nav(tab)}
          {t && <Mini t={t} />}
          {shrink && nav(tab === 0 ? 2 : 0)}
          {tab >= 0 && <nav className="pill">{tabs.map((_, i) => nav(i))}</nav>}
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
