import { useState } from "react";
import {
  Bookmark,
  MoonStar,
  Zap,
  Plus,
  ChevronLeft,
  Check,
  Trash2,
} from "lucide-react";
import { back, player, toast, set } from "./core";
import "./sound.css";

const presets: Record<string, number[]> = {
  Нейтральный: [0, 0, 0, 0, 0, 0],
  Басы: [6, 4, 1, 0, 0, 0],
  Высокие: [0, 0, 0, 1, 3, 6],
  Вокал: [-3, -1, 1, 4, 3, 1],
  Рок: [5, 3, -2, 0, 3, 5],
};
const labels = ["60", "150", "400", "1k", "2.4k", "15k"];
const storageKey = "aura-sound-presets";
type Saved = {
  name: string;
  bands: number[];
  sound: ReturnType<typeof player.getState>["sound"];
};
function readSaved(): Saved[] {
  try {
    return JSON.parse(localStorage.getItem(storageKey) || "[]");
  } catch {
    return [];
  }
}

function Bands({
  bands,
  onChange,
}: {
  bands: number[];
  onChange: (i: number, v: number) => void;
}) {
  return (
    <div className="bands">
      {labels.map((label, i) => (
        <label key={label}>
          {bands[i]}
          <span className="band">
            <i style={{ height: ((bands[i] + 12) / 24) * 100 + "%" }} />
            <input
              aria-label={label + " Гц"}
              type="range"
              min="-12"
              max="12"
              value={bands[i]}
              onChange={(e) => onChange(i, +e.target.value)}
            />
          </span>
          <small>{label}</small>
        </label>
      ))}
    </div>
  );
}

function storePresets(items: Saved[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(items));
    return true;
  } catch {
    toast("Не удалось сохранить пресеты");
    return false;
  }
}

function apply(item: Saved) {
  player.setState({
    sound: item.sound,
    eqBands: item.bands,
    eqPreset: item.name,
    eqPreAmp: 0,
  });
}

export function NewPreset() {
  const [bands, adjust] = useState(() => player.getState().eqBands);
  const [text, type] = useState("");
  const saved = readSaved();
  const code = text.trim().toUpperCase().startsWith("AURA:");
  let index = saved.length + 1;
  while (saved.some((item) => item.name === "Мой звук " + index)) index++;
  const name = code ? "Мой звук " + index : text.trim();
  const duplicate = [
    ...Object.keys(presets),
    ...saved.map((x) => x.name),
    "flat",
    "custom",
  ].some((x) => x.toLowerCase() === name.toLowerCase());
  const valid =
    !code ||
    /^AURA:(-?(?:[0-9]|1[0-2]),){5}-?(?:[0-9]|1[0-2])$/i.test(text.trim());
  function create() {
    if (!name || duplicate || !valid) return;
    const item = {
      name,
      bands: code ? text.trim().slice(5).split(",").map(Number) : bands,
      sound: player.getState().sound,
    };
    if (storePresets([...saved, item])) {
      apply(item);
      back();
    }
  }
  return (
    <form
      className="sound new-preset"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <Bands
        bands={bands}
        onChange={(i, v) => adjust(bands.map((x, j) => (j === i ? v : x)))}
      />
      <input
        autoFocus
        className="preset-name"
        placeholder="Название или код пресета"
        maxLength={40}
        value={text}
        onChange={(e) => type(e.target.value)}
      />
      {duplicate && <small>Такое название уже занято</small>}
      {!valid && <small>Формат кода AURA:0,0,0,0,0,0</small>}
      <button
        type="submit"
        className="wide primary"
        disabled={!name || duplicate || !valid}
      >
        <Check />
        Создать
      </button>
    </form>
  );
}

export function Sound() {
  const active = player((s) => s.eqPreset),
    sound = player((s) => s.sound),
    bands = player((s) => s.eqBands),
    volume = player((s) => s.volume);
  const [saved, save] = useState(readSaved),
    [custom, show] = useState(false);
  const update = (patch: Partial<typeof sound>) =>
    player.setState({ sound: { ...sound, ...patch } });
  const selected = saved.find((x) => x.name === active);
  function remove() {
    const next = saved.filter((x) => x.name !== active);
    if (storePresets(next)) {
      save(next);
      player.getState().setEqPreset("Нейтральный", presets.Нейтральный, 0);
    }
  }
  function remember() {
    if (!selected) {
      set({ sheet: "Новый пресет" });
      return;
    }
    const next = saved.map((x) =>
      x === selected ? { ...x, bands, sound } : x,
    );
    if (storePresets(next)) {
      save(next);
      toast("Пресет сохранён");
    }
  }
  return (
    <div className="sound">
      <h3>Скорость</h3>
      <div className="sound-row">
        {["Slowed", "Default", "Speed", "Своя"].map((mode, i) => (
          <button
            key={mode}
            aria-pressed={sound.mode === mode}
            onClick={() => {
              update({ mode });
              show(i === 3);
            }}
          >
            {i === 0 ? <MoonStar /> : i === 2 ? <Zap /> : null}
            {mode}
          </button>
        ))}
      </div>
      {custom ? (
        <div className="custom-speed">
          <h3>
            <button onClick={() => show(false)}>
              <ChevronLeft />
              Эквалайзер
            </button>
          </h3>
          <output>{sound.custom.toFixed(2)}×</output>
          <input
            aria-label="Своя скорость"
            type="range"
            min=".25"
            max="2"
            step=".05"
            value={sound.custom}
            onChange={(e) => update({ custom: +e.target.value })}
          />
          <div className="speed-limits">
            <span>0.25×</span>
            <button onClick={() => update({ custom: 1 })}>Сбросить</button>
            <span>2×</span>
          </div>
        </div>
      ) : (
        <>
          <h3>
            Эквалайзер
            <span className="preset-actions">
              {selected && (
                <button aria-label="Удалить пресет" onClick={remove}>
                  <Trash2 />
                </button>
              )}
              <button
                aria-label="Создать пресет"
                onClick={() => set({ sheet: "Новый пресет" })}
              >
                <Plus />
              </button>
            </span>
          </h3>
          <div className="sound-row presets">
            {saved
              .slice()
              .reverse()
              .map((item) => (
                <button
                  key={item.name}
                  aria-pressed={active === item.name}
                  onClick={() => apply(item)}
                >
                  {item.name}
                </button>
              ))}
            {Object.entries(presets).map(([name, values]) => (
              <button
                key={name}
                aria-pressed={
                  active === name ||
                  (active === "flat" && name === "Нейтральный")
                }
                onClick={() => player.getState().setEqPreset(name, values, 0)}
              >
                {name}
              </button>
            ))}
          </div>
          <Bands
            bands={bands}
            onChange={(i, v) =>
              selected
                ? player.setState({
                    eqBands: bands.map((b, j) => (j === i ? v : b)),
                  })
                : player.getState().setEqBand(i, v)
            }
          />
        </>
      )}
      <h3>Пространство</h3>
      <div className="sound-row">
        {[0, 8, 16].map((space) => (
          <button
            key={space}
            aria-pressed={space === sound.space}
            onClick={() => update({ space })}
          >
            {space ? space + "D" : "Обычный"}
          </button>
        ))}
      </div>
      <label className="room">
        <i style={{ width: sound.reverb + "%" }} />
        <span>Реверб</span>
        <span>{sound.reverb}%</span>
        <input
          aria-label="Реверб"
          type="range"
          min="0"
          max="100"
          value={sound.reverb}
          onChange={(e) => update({ reverb: +e.target.value })}
        />
      </label>
      <button className="wide remember" onClick={remember}>
        <Bookmark />
        Запомнить
      </button>
      <details>
        <summary>Дополнительно</summary>
        <label className="item">
          Громкость
          <input
            type="range"
            min="0"
            max="1"
            step=".01"
            value={volume}
            onChange={(e) => player.getState().setVolume(+e.target.value)}
          />
        </label>
        <button className="wide" onClick={() => set({ sheet: "Текст" })}>
          Настройки текста
        </button>
      </details>
    </div>
  );
}
