import { useId, useRef, useEffect } from "react";
import { Play } from "lucide-react";
import { useFade } from "../services/fade";
import { back, change, prefs, set } from "./core";
import { Header } from "./common";
import "./playerOptions.css";

const styles = [
  "Классический",
  "Тонкий",
  "Плавный",
  "Волнистый",
  "Переливы",
  "Волновой",
  "Живая волна",
];
const shapes = ["Круг", "Квадрат", "Чистый"];
export function shapeName(s: string) {
  return s === "Скруглённый квадрат" ? "Квадрат" : s === "Капсула" ? "Круг" : s;
}
const sine = "M0 16" + " q8 -6 16 0 t16 0".repeat(12);
const bars = Array.from({ length: 44 }, (_, i) => {
  const x = 2 + (i * 316) / 43,
    h = 4 + Math.abs(Math.sin(i * 1.7) * Math.sin(i * 0.18)) * 7;
  return "M" + x + " " + (16 - h) + "v" + h * 2;
}).join("");

export function SeekArt({
  style,
  progress = 0.45,
  playing = false,
  clock,
}: {
  style: string;
  progress?: number;
  playing?: boolean;
  clock?: () => number | undefined;
}) {
  const clip = useId();
  const svg = useRef<SVGSVGElement>(null);
  const x = Math.min(1, Math.max(0, progress || 0)) * 320;
  const live = style === "Живая волна",
    bar = live || style === "Плавный",
    wave = style === "Волнистый" || live;
  const thin = style === "Тонкий",
    ticks = style === "Волновой";
  const end = Math.max(0, x - (bar ? 7 : 0));
  useEffect(() => {
    if (!clock || !playing || !svg.current) return;
    const root = svg.current;
    const rest = root.querySelector("[data-rest]"),
      line = root.querySelector("[data-line]"),
      mask = root.querySelector("rect"),
      thumb = root.querySelector("[data-thumb]"),
      dot = root.querySelector("circle"),
      flow = root.querySelector("[data-flow]");
    let frame = 0,
      last = -1;
    function draw() {
      frame = requestAnimationFrame(draw);
      const position = clock?.();
      if (position === undefined || !Number.isFinite(position)) return;
      const x = Math.max(0, Math.min(320, position * 320));
      if (x === last) return;
      last = x;
      const end = Math.max(0, x - (bar ? 7 : 0));
      rest?.setAttribute(
        "d",
        "M" + Math.min(320, x + (bar ? 7 : 0)) + " 16H320",
      );
      line?.setAttribute("d", "M0 16H" + end);
      mask?.setAttribute("width", String(end));
      thumb?.setAttribute(
        "d",
        "M" + Math.max(2, Math.min(x, 318)) + (live ? " 8v16" : " 4v24"),
      );
      dot?.setAttribute("cx", String(x));
      flow?.setAttribute("transform", "scale(" + x / 140 + " 1)");
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [playing, clock, style, bar, live]);
  return (
    <svg
      ref={svg}
      className="seek-art"
      viewBox="0 0 320 32"
      preserveAspectRatio="none"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      style={{ strokeWidth: thin ? 1.8 : 3.6 }}
      strokeLinecap="round"
    >
      {ticks ? (
        <path d={bars} opacity=".28" />
      ) : (
        <path
          data-rest=""
          d={"M" + Math.min(320, x + (bar ? 7 : 0)) + " 16H320"}
          opacity=".3"
        />
      )}
      {(end > 0 || playing) &&
        (wave || ticks ? (
          <>
            <defs>
              <clipPath id={clip}>
                <rect width={end} height={32} />
              </clipPath>
            </defs>
            <g clipPath={"url(#" + clip + ")"}>
              <path
                d={ticks ? bars : sine}
                className={live && playing ? "wave-flow" : undefined}
              />
            </g>
          </>
        ) : (
          <path data-line="" d={"M0 16H" + end} />
        ))}
      {style === "Переливы" && (
        <g
          stroke="none"
          fill="currentColor"
          data-flow=""
          transform={"scale(" + x / 140 + " 1)"}
        >
          <path opacity=".2" d="M0 16C30 -13 45 26 86 9Q105 1 140 16Z" />
          <path opacity=".28" d="M0 16C45 4 55 21 80 13S118 3 140 16Z" />
          <path opacity=".17" d="M0 16Q57 0 83 11T140 16Z" />
        </g>
      )}
      {bar && (
        <path
          data-thumb=""
          d={"M" + Math.max(2, Math.min(x, 318)) + (live ? " 8v16" : " 4v24")}
        />
      )}
      {(thin || style === "Переливы") && (
        <circle
          cx={x}
          cy="16"
          r={thin ? 6 : 5}
          stroke="none"
          fill="currentColor"
        />
      )}
    </svg>
  );
}

function Shape({ value }: { value: string }) {
  return (
    <span data-shape={shapeName(value)}>
      <span className="shape-demo">
        <Play fill="currentColor" size={12} />
      </span>
    </span>
  );
}

export function PlayerSettings() {
  const { seekStyle, playShape } = prefs(),
    seconds = useFade((s) => s.seconds);
  return (
    <>
      <Header title="Плеер" />
      <section className="player-prefs">
        <button onClick={() => set({ sheet: "Ползунок" })}>
          <span>
            Ползунок<small>Вид полосы перемотки</small>
          </span>
          <i>
            <SeekArt style={seekStyle} />
          </i>
        </button>
        <button onClick={() => set({ sheet: "Кнопка воспроизведения" })}>
          <span>
            Кнопка воспроизведения<small>Форма кнопки воспроизведения</small>
          </span>
          <i>
            <Shape value={playShape} />
          </i>
        </button>
      </section>
      <label className="fade-control">
        Плавное затухание <span>{seconds ? seconds + " с" : "Выкл."}</span>
        <input
          aria-label="Плавное затухание"
          type="range"
          min="0"
          max="12"
          step=".5"
          value={seconds}
          onChange={(e) => useFade.setState({ seconds: +e.target.value })}
        />
      </label>
    </>
  );
}

export function PlayerOptions({ kind }: { kind: string }) {
  const seek = kind === "Ползунок",
    selected = prefs((s) => (seek ? s.seekStyle : shapeName(s.playShape)));
  return (
    <div className="player-choices">
      {(seek ? styles : shapes).map((value) => (
        <button
          key={value}
          aria-pressed={selected === value}
          onClick={() => {
            change(seek ? { seekStyle: value } : { playShape: value });
            back();
          }}
        >
          <i>{seek ? <SeekArt style={value} /> : <Shape value={value} />}</i>
          {value}
        </button>
      ))}
    </div>
  );
}
