import { ProgressCard } from "./settings";
import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import { art, player, share, search, cover } from "./core";
import { Art, Header, Tabs } from "./common";
import { useEvents, useSyncStatus, refreshStats } from "./events";
import {
  totalsFromEvents,
  type ListeningTotals,
} from "../utils/listeningTotals";
import { extractTrackTheme } from "../utils/trackColorExtractor";
import { useFriendsStore } from "../store/useFriendsStore";

const portraits = new Map<string,Promise<string>>();
function artistImage(name:string) {
  const key=name.toLocaleLowerCase();
  const cached=portraits.get(key);
  if(cached)return cached;
  const task=search(name,"artist").then(data=>cover(data.artists?.results?.find((x:any)=>x.name?.toLocaleLowerCase()===key))).catch(()=>"");
  portraits.set(key,task);
  task.then(url=>{if(!url)portraits.delete(key)});
  return task;
}
function StatArt({name,fallback}:{name?:string;fallback?:string|null}){
  const first=name?.split(",")[0].trim() || "";
  const local=player(s=>s.history.find(x=>x.artistImage && x.artist.split(",")[0].trim()===first)?.artistImage);
  const [url,setUrl]=useState("");
  useEffect(()=>{
    let live=true;
    setUrl("");
    if(first&&!local)void artistImage(first).then(x=>{if(live)setUrl(x)});
    return ()=>{live=false};
  },[first,local]);
  return <Art round url={local||url||fallback} icon={first[0]?.toUpperCase()}/>;
}
function StatCover({track,local}:{track?:ReturnType<typeof top>[number];local?:string|null}){
  const [url,setUrl]=useState("");
  const id=track?.trackId,title=track?.title,artist=track?.artist;
  useEffect(()=>{
    let live=true;
    setUrl("");
    if(local||!title||!artist)return;
    const key="track:"+JSON.stringify([id,title,artist]);
    let task=portraits.get(key);
    if(!task){
      task=search(artist+" "+title,"track").then(data=>{
        const tracks=data.tracks?.results||[];
        return cover(tracks.find((x:any)=>"ya_"+x.id===id)||tracks.find((x:any)=>
          x.title?.toLowerCase()===title.toLowerCase()&&x.artists?.some((a:any)=>a.name.toLowerCase()===artist.split(",")[0].trim().toLowerCase())
        ));
      }).catch(()=>"");
      portraits.set(key,task);
      task.then(url=>{if(!url)portraits.delete(key)});
    }
    task.then(url=>{if(live)setUrl(url)});
    return ()=>{live=false};
  },[id,title,artist,local]);
  return <Art url={local||url}/>;
}
const minutes = (s: number) =>
  s >= 3600
    ? Math.floor(s / 3600) + " ч " + Math.floor((s % 3600) / 60) + " мин"
    : s >= 60
      ? Math.floor(s / 60) + " мин"
      : s + " с";
const top = (s: ListeningTotals) =>
  Object.values(s.perTrack).sort(
    (a, b) => b.plays - a.plays || b.seconds - a.seconds,
  );
function artists(s: ListeningTotals) {
  const map = new Map<string, ReturnType<typeof top>[number]>();
  for (const t of top(s)) {
    const x = map.get(t.artist);
    if (x) {
      x.seconds += t.seconds;
      x.plays += t.plays;
    } else map.set(t.artist, { ...t, title: t.artist });
  }
  return [...map.values()].sort((a, b) => b.seconds - a.seconds);
}
const ranges = ["Неделя", "Месяц", "Год", "Всё время"];
const month = (d: Date) => d.getFullYear() * 12 + d.getMonth();
export function Stats() {
  const sync = useSyncStatus();
  const rows = useEvents(),
    history = player((s) => s.history),
    friends = useFriendsStore((s) => s.friends);
  const [period, choose] = useState(ranges[3]),
    [unit, metric] = useState("Время"),
    [selected, pick] = useState(0),
    [detail, expand] = useState(false),
    [tab, switchTo] = useState("Треки"),
    [bg, color] = useState("#393437");
  const days = [7, 30, 365, 0][ranges.indexOf(period)],
    now = new Date(),
    date = (offset: number) =>
      +new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const from = days ? date(1 - days) : 0,
    cur = rows.filter((x) => x.at >= from),
    summary = totalsFromEvents(cur),
    prev = totalsFromEvents(
      rows.filter((x) => x.at < from && x.at >= date(1 - 2 * days)),
    );
  const value = unit === "Время" ? "seconds" : "plays",
    total = summary[value];
  const bars = Array.from(
    { length: days === 7 ? 7 : days === 30 ? 10 : 12 },
    (_, i) => {
      const range = days === 7 ? 1 : days === 30 ? 3 : 31;
      const list =
        days < 365 && days
          ? cur.filter(
              (x) =>
                x.at >= date(1 - days + i * range) &&
                x.at < date(1 - days + (i + 1) * range),
            )
          : cur.filter(
              (x) => x.at && month(new Date(x.at)) === month(now) - 11 + i,
            );
      return {
        n: totalsFromEvents(list)[value],
        label:
          days === 7
            ? new Date(date(i - 6)).toLocaleDateString("ru", {
                weekday: "short",
              })
            : days === 30
              ? new Date(date(i * 3 - 29)).getDate()
              : new Date(
                  now.getFullYear(),
                  now.getMonth() - 11 + i,
                ).toLocaleString("ru", { month: "short" })[0],
      };
    },
  );
  const lead = top(summary)[0],
    names = artists(summary),
    months = Array.from(
      new Set(rows.filter((x) => x.at).map((x) => month(new Date(x.at)))),
    ).sort((a, b) => b - a);
  const key = selected || months[0],
    label = (k: number) =>
      new Date(Math.floor(k / 12), k % 12).toLocaleString("ru", {
        month: "long",
        year: "numeric",
      });
  const monthly = totalsFromEvents(
      rows.filter((x) => x.at && month(new Date(x.at)) === key),
    ),
    tracks = top(monthly),
    people = artists(monthly),
    list = tab === "Треки" ? tracks : people;
  const pic = (t?: typeof lead) =>
    art(
      history.find(
        (x) =>
          x.id === t?.trackId ||
          (x.title === t?.title && x.artist === t.artist),
      ),
    );
  const image = pic(tracks[0]);
  useEffect(() => {
    let alive = true;
    if (image)
      extractTrackTheme(image).then((x) => {
        if (alive) color(x.colors.bgSurfaceHover);
      });
    else color("#393437");
    return () => {
      alive = false;
    };
  }, [image]);
  const comparable = friends.filter((x) => x.totalHours != null);
  return (
    <>
      <Header title="Статистика" />
      <ProgressCard inStats />
      {sync && (
        <button className="sync-status" onClick={refreshStats}>
          {sync} ↻
        </button>
      )}
      <Tabs items={ranges} value={period} on={choose} />
      {rows.some((x) => !x.at) && (
        <small>Прослушивания без даты входят только в «Всё время».</small>
      )}
      <div className="panel stats">
        <div className="bar">
          <h1 className="grow">
            {value === "seconds" ? minutes(total) : total}
          </h1>
          <Tabs items={["Время", "Треки"]} value={unit} on={metric} />
        </div>
        {prev[value] > 0 && (
          <small>
            {total >= prev[value] ? "+" : ""}
            {Math.round((total / prev[value] - 1) * 100)}% к прошлому периоду
          </small>
        )}
        <div className="bars">
          {bars.map(({ n, label }, i) => (
            <span key={i}>
              <b
                style={{
                  height: Math.max(
                    2,
                    (115 * n) / Math.max(1, ...bars.map((x) => x.n)),
                  ),
                }}
              />
              {label}
            </span>
          ))}
        </div>
        {!days && (
          <small>
            На графике только записи с датой за последние 12 месяцев
          </small>
        )}
      </div>
      <div className="grid">
        {[names[0], lead].map((x, i) => (
          <div key={i}>
            <h3>{i ? "Трек" : "Артист"}</h3>
            <div className="panel stats cut">
              {!i ? <StatArt name={x?.title} fallback={pic(x)} /> : <StatCover track={x} local={pic(x)}/> }
              {x?.title || "Нет данных"}
              <small>{minutes(x?.seconds || 0)}</small>
            </div>
          </div>
        ))}
      </div>
      {!days && !!comparable.length && (
        <p>
          Среди друзей по времени · №{" "}
          {1 +
            comparable.filter(
              (x) => Number(x.totalHours) * 3600 > summary.seconds,
            ).length}
        </p>
      )}
      {names.length > 1 && (
        <>
          <h2>Ещё любите</h2>
          <div className="grid">
            {names.slice(1, 11).map((x) => (
              <div key={x.title} className="track">
                <StatArt name={x.title} fallback={pic(x)} />
                <span className="cut">
                  {x.title}
                  <small>{minutes(x.seconds)}</small>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      {months.length > 0 && (
        <div className="panel month" style={{ background: bg }}>
          {!detail ? (
            <button className="summary" onClick={() => expand(true)}>
              <h2>{label(key)}</h2>
              <p>Время с музыкой</p>
              <h1>{minutes(monthly.seconds)}</h1>
              {[tracks[0], people[0]].map((x, i) => (
                <div className="item" key={i}>
                  {i ? <StatArt name={x?.title} fallback={pic(x)}/> : <StatCover track={x} local={pic(x)}/> }
                  <span>
                    <small>{i ? "Артист месяца" : "Трек месяца"}</small>
                    {x?.title}
                  </span>
                </div>
              ))}
            </button>
          ) : (
            <>
              <div className="rail headings">
                {months.map((k) => (
                  <button
                    key={k}
                    className={key === k ? "" : "muted"}
                    onClick={() => pick(k)}
                  >
                    {label(k)}
                  </button>
                ))}
              </div>
              <Tabs
                items={["Треки", "Артисты", "В цифрах"]}
                value={tab}
                on={switchTo}
              />
              {tab === "В цифрах" ? (
                <h2>
                  {minutes(monthly.seconds)} · {monthly.plays} прослушиваний ·{" "}
                  {people.length} артистов
                </h2>
              ) : (
                list.slice(0, 5).map((x, i) => (
                  <div className={"item " + (!i ? "winner" : "")} key={i}>
                    {tab === "Артисты" ? <StatArt name={x.title} fallback={pic(x)}/> : <StatCover track={x} local={pic(x)}/> }
                    <span className="grow">
                      <b>{i + 1} </b>
                      {x.title}
                      <small>{x.plays} прослушиваний</small>
                    </span>
                  </div>
                ))
              )}
              <button
                className="wide"
                onClick={() =>
                  share(
                    [
                      "Aura · " + label(key),
                      minutes(monthly.seconds),
                      ...list.slice(0, 5).map((x) => x.title),
                    ].join("\n"),
                  )
                }
              >
                <Share2 />
                Поделиться
              </button>
              <button className="wide" onClick={() => expand(false)}>
                Свернуть
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
