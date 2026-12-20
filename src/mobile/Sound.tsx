import { useState } from "react";
import { Bookmark, MoonStar, Zap, Plus, ChevronLeft } from "lucide-react";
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

export function Sound() {
  const sound = player((s) => s.sound),
    bands = player((s) => s.eqBands),
    volume = player((s) => s.volume);
  const [saved, save] = useState(readSaved),
    [custom, show] = useState(false);
  const update = (patch: Partial<typeof sound>) =>
    player.setState({ sound: { ...sound, ...patch } });
  function remember() {
    const name = "Мой звук " + (saved.length + 1);
    const next = [...saved, { name, bands, sound }];
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      save(next);
      back();
      toast("Сохранено в пресетах · " + name);
    } catch {
      toast("Не удалось сохранить пресет");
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
            <button aria-label="Сохранить пресет" onClick={remember}>
              <Plus />
            </button>
          </h3>
          <div className="sound-row presets">
            {saved
              .slice()
              .reverse()
              .map((item) => (
                <button
                  key={item.name}
                  onClick={() =>
                    player.setState({
                      sound: item.sound,
                      eqBands: item.bands,
                      eqPreset: item.name,
                      eqPreAmp: 0,
                    })
                  }
                >
                  {item.name}
                </button>
              ))}
            {Object.entries(presets).map(([name, values]) => (
              <button
                key={name}
                aria-pressed={values.every((v, i) => bands[i] === v)}
                onClick={() => player.getState().setEqPreset(name, values, 0)}
              >
                {name}
              </button>
            ))}
          </div>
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
                    onChange={(e) =>
                      player.getState().setEqBand(i, +e.target.value)
                    }
                  />
                </span>
                <small>{label}</small>
              </label>
            ))}
          </div>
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
