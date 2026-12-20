import { useEffect, useState } from "react";
import {
  Check,
  Plus,
  Image,
  Trash2,
  SlidersHorizontal,
  Smartphone,
  LayoutGrid,
  Link2,
  Shuffle,
} from "lucide-react";
import { create } from "zustand";
import { art, back, change, player, prefs, run, set, toast, ui } from "./core";
import { Art, Header, Tabs } from "./common";
import { extractTrackTheme } from "../utils/trackColorExtractor";

const colors: Record<string, string> = {
  Трек: "#b89b94",
  Нейтральная: "#bcbcbc",
  AMOLED: "#ffffff",
  Небо: "#579afa",
  Мята: "#3be5b6",
  Фиолетовая: "#b67bfd",
  Цветочная: "#ff819a",
  Песочная: "#ffc04a",
  Аква: "#30d8e6",
  Закат: "#ff7745",
  Графит: "#8cb3dc",
};
const keys = Object.keys(colors);
const targets = ["Фон приложения", "Фон плеера", "Обложка", "Ползунок"];
const icons = [Smartphone, LayoutGrid, Image, SlidersHorizontal];
const media = create<{
  url: string;
  key: string;
  urls: Record<string, string>;
}>(() => ({ url: "", key: targets[0], urls: {} }));
function file(id: string, blob?: Blob, remove = false): Promise<Blob> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open("aura-pictures", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("pictures");
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      const db = req.result,
        tx = db.transaction(
          "pictures",
          blob || remove ? "readwrite" : "readonly",
        ),
        store = tx.objectStore("pictures");
      const op = remove
        ? store.delete(id)
        : blob
          ? store.put(blob, id)
          : store.get(id);
      tx.oncomplete = () => {
        db.close();
        ok(op.result as Blob);
      };
      tx.onabort = () => fail(tx.error);
    };
  });
}
export function useSlots() {
  const urls = media((s) => s.urls),
    slots = prefs((s) => s.slots);
  return Object.fromEntries(
    Object.entries(slots).map(([k, v]) => [k, urls[v] || v]),
  );
}
export function useAppearance() {
  const p = prefs(),
    slots = useSlots(),
    pic = player((s) => art(s.queue[s.currentTrackIndex])),
    [tone, color] = useState(""),
    [system, light] = useState(
      matchMedia("(prefers-color-scheme:light)").matches,
    );
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme:light)"),
      update = () => light(mq.matches);
    mq.addEventListener("change", update);
    if (p.random) change({ theme: shuffleTheme() });
    for (const id of p.images.filter((x) => x.startsWith("local:")))
      file(id)
        .then((blob) => {
          if (blob)
            media.setState((s) => ({
              urls: { ...s.urls, [id]: URL.createObjectURL(blob) },
            }));
        })
        .catch(() => {});
    return () => mq.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    let alive = true;
    if (pic)
      extractTrackTheme(pic).then((v) => {
        if (alive) color(v.colors.accent);
      });
    return () => {
      alive = false;
    };
  }, [pic]);
  useEffect(() => {
    const style = document.documentElement.style,
      white = p.mode === "Светлая" || (p.mode === "Системная" && system);
    const accent =
      p.theme === "Трек" && tone ? tone : colors[p.theme] || "#fff";
    const base = white ? "#fafafa" : "#000",
      ink = white ? "#121212" : "white";
    const vars: Record<string, string> = {
      "--art-tone": (pic && tone) || accent,
      "--accent": white && p.theme === "AMOLED" ? ink : accent,
      "--ink": ink,
      "--base": base,
      "--bg":
        p.theme === "AMOLED"
          ? base
          : "color-mix(in srgb," + accent + " 7%," + base + ")",
      "--glass": 100 - p.alpha + "%",
      "--font":
        p.font === "Системный"
          ? '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'
          : p.font + ",sans-serif",
      "--wall":
        slots[targets[0]] && (!p.fallback[targets[0]] || !pic)
          ? 'url("' + slots[targets[0]] + '")'
          : "none",
    };
    for (const [k, v] of Object.entries(vars)) style.setProperty(k, v);
    style.fontSize = p.size + "px";
    document.documentElement.classList.toggle("still", !p.motion);
  }, [p, slots[targets[0]], system, tone, pic]);
}
function shuffleTheme() {
  return keys[Math.floor(Math.random() * keys.length)];
}
export function Switch({
  label,
  value,
  on,
}: {
  label: string;
  value: boolean;
  on: (value: boolean) => void;
}) {
  return (
    <label className="item">
      <span className="grow">{label}</span>
      <input type="checkbox" checked={value} onChange={() => on(!value)} />
    </label>
  );
}
export function Look() {
  const p = prefs();
  return (
    <>
      <Header title="Вид" />
      <p>Режим темы</p>
      <Tabs
        items={["Системная", "Тёмная", "Светлая"]}
        value={p.mode}
        on={(mode) => change({ mode })}
      />
      <div className="bar">
        <p className="grow">Тема</p>
        <button
          aria-label="Случайная тема"
          onClick={() => change({ theme: shuffleTheme() })}
        >
          <Shuffle />
        </button>
      </div>
      <div className="palette">
        {keys.map((k) => (
          <button
            key={k}
            className={p.theme === k ? "chosen" : ""}
            onClick={() => change({ theme: k })}
          >
            <span style={{ color: colors[k] }}>
              <i />
            </span>
            {k}
          </button>
        ))}
      </div>
      <div className="panel">
        <Switch
          label="Случайная тема при запуске"
          value={p.random}
          on={(random) => change({ random })}
        />
        <Switch
          label="Анимации"
          value={p.motion}
          on={(motion) => change({ motion })}
        />
        <label className="item">
          Стиль вкладок
          <select
            value={p.nav}
            onChange={(e) => change({ nav: e.target.value })}
          >
            <option>Плавающие</option>
            <option>Закреплённые</option>
          </select>
        </label>
        <label className="item">
          Шрифт
          <select
            value={p.font}
            onChange={(e) => change({ font: e.target.value })}
          >
            {[
              "Системный",
              "Inter",
              "Manrope",
              "Montserrat",
              "Comfortaa",
              "Oswald",
              "Unbounded",
              "Rubik",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="item">
          Размер
          <input
            type="range"
            min="13"
            max="21"
            value={p.size}
            onChange={(e) => change({ size: +e.target.value })}
          />
          {p.size}px
        </label>
        <label className="item">
          Прозрачность
          <input
            type="range"
            min="0"
            max="70"
            value={p.alpha}
            onChange={(e) => change({ alpha: +e.target.value })}
          />
          {p.alpha}%
        </label>
      </div>
    </>
  );
}
function Gallery() {
  const images = prefs((s) => s.images),
    urls = media((s) => s.urls);
  return (
    <div className="gallery">
      {images.map((x) => (
        <button
          key={x}
          onClick={() => {
            media.setState({ url: x });
            set({ sheet: "Изображение" });
          }}
        >
          <Art large url={urls[x] || x} />
        </button>
      ))}
    </div>
  );
}
export function Customize() {
  const p = prefs();
  return (
    <>
      <Header title="Кастомизация" />
      <p>Активно</p>
      <div className="panel">
        {targets.map((k, i) => {
          const Icon = icons[i];
          return (
            <button
              key={k}
              className="item"
              onClick={() => {
                media.setState({ key: k });
                set({ sheet: p.images.length ? "Выбор" : "Загрузка" });
              }}
            >
              <Icon />
              <span className="grow">
                {k}
                <small>{p.slots[k] ? "Активно" : "Не используется"}</small>
              </span>
              {p.slots[k] ? <Check /> : <Plus />}
            </button>
          );
        })}
      </div>
      <div className="bar">
        <p className="grow">Библиотека</p>
        <button
          aria-label="Добавить изображение"
          onClick={() => set({ sheet: "Загрузка" })}
        >
          <Plus />
        </button>
      </div>
      <Gallery />
      <div className="bar">
        <p className="grow">Пресеты</p>
        <button
          aria-label="Сохранить пресет"
          onClick={() =>
            change({
              presets: [
                ...p.presets,
                {
                  name: p.theme + " · " + new Date().toLocaleTimeString(),
                  theme: p.theme,
                  slots: p.slots,
                  fallback: p.fallback,
                },
              ],
            })
          }
        >
          <Plus />
        </button>
      </div>
      {!p.presets.length && (
        <div className="panel empty">
          Нет сохранённых пресетов
          <small>Нажми плюс, чтобы сохранить текущий вид</small>
        </div>
      )}
      {p.presets.map((x, i) => (
        <div className="item panel" key={i}>
          <button
            className="grow"
            onClick={() => {
              change({ theme: x.theme, slots: x.slots, fallback: x.fallback });
              toast("Применено");
            }}
          >
            {x.name}
          </button>
          <button
            aria-label="Удалить пресет"
            onClick={() =>
              change({ presets: p.presets.filter((y) => y !== x) })
            }
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </>
  );
}
export function MediaSheet() {
  const p = prefs(),
    sheet = ui((s) => s.sheet),
    { url, key, urls } = media(),
    [input, type] = useState("");
  function add(blob?: File) {
    run(async () => {
      if (!blob && !/^https:\/\//i.test(input.trim())) throw Error();
      const img = new window.Image(),
        id = blob ? "local:" + Date.now() : new URL(input.trim()).href;
      img.src = blob ? URL.createObjectURL(blob) : id;
      await img.decode();
      if (blob) {
        await file(id, blob);
        media.setState({ urls: { ...urls, [id]: img.src } });
      }
      change({ images: [...new Set([...p.images, id])] });
      media.setState({ url: id });
      set({ sheet: "Изображение" });
    }, "Изображение не загрузилось");
  }
  if (sheet === "Загрузка")
    return (
      <>
        <label className="panel item">
          <Link2 />
          <input
            value={input}
            onChange={(e) => type(e.target.value)}
            placeholder="Ссылка на изображение или GIF"
          />
          {input && (
            <button aria-label="Добавить" onClick={() => add()}>
              <Check />
            </button>
          )}
        </label>
        <label className="wide">
          <Image />
          Выбрать с устройства
          <input
            hidden
            type="file"
            accept="image/*"
            onChange={(e) => {
              if (e.target.files?.[0]) add(e.target.files[0]);
            }}
          />
        </label>
      </>
    );
  if (sheet === "Выбор")
    return (
      <>
        <h2>{key}</h2>
        <Gallery />
        <button className="wide" onClick={() => set({ sheet: "Загрузка" })}>
          Добавить изображение
        </button>
      </>
    );
  const clean = (map: Record<string, string>) =>
    Object.fromEntries(Object.entries(map).filter(([, v]) => v !== url));
  return (
    <>
      <img className="preview" src={urls[url] || url} />
      <p>Применить к</p>
      <div className="grid">
        {targets.map((k) => (
          <button
            key={k}
            className={"pill " + (p.slots[k] === url ? "primary" : "")}
            onClick={() => {
              media.setState({ key: k });
              change({
                slots: { ...p.slots, [k]: p.slots[k] === url ? "" : url },
              });
            }}
          >
            {k}
          </button>
        ))}
      </div>
      <p>Режим · {key}</p>
      <Tabs
        items={["Всегда", "Заглушка"]}
        value={p.fallback[key] ? "Заглушка" : "Всегда"}
        on={(x) =>
          change({ fallback: { ...p.fallback, [key]: x === "Заглушка" } })
        }
      />
      <button
        className="wide red"
        onClick={() =>
          run(async () => {
            if (urls[url]) {
              await file(url, undefined, true);
              URL.revokeObjectURL(urls[url]);
            }
            change({
              images: p.images.filter((x) => x !== url),
              slots: clean(p.slots),
              presets: p.presets.map((x) => ({ ...x, slots: clean(x.slots) })),
            });
            back();
          })
        }
      >
        <Trash2 />
        Удалить
      </button>
    </>
  );
}
