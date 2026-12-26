import { useDismiss, dismissTap } from "./useDismiss";
import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  UserPlus,
  Users,
  Search,
  X,
  UserRoundX,
  Smartphone,
  Pin,
  PinOff,
  Play,
  UserRound,
} from "lucide-react";
import {
  auth,
  art,
  back,
  go,
  library,
  player,
  set,
  ui,
  play,
  search,
  mapTrack,
  toast,
  type Track,
} from "./core";
import { Art } from "./common";
import {
  AvatarFrame,
  BannerDecor,
  BadgeRow,
  LevelShield,
} from "../components/decor/Decor";
import { ProfileMedia } from "../components/ProfileMedia";
import {
  getNicknameFontFamily,
  getNicknameEffectStyle,
} from "../utils/profileStyles";
import { economyFor } from "../utils/levels";
import { useFriendsStore as friends } from "../store/useFriendsStore";
import type { CloudUser } from "../store/useAuthStore";
import { pocketBaseService as cloud } from "../services/PocketBaseService";
import { getPerson, listens, progress, desktopStats, mergeAccount } from "./accountData";
import { useTotals } from "./events";
import "./names.css";
import "./social.css";

const openPerson = (id: string) =>
  go({ personId: id, name: "Профиль", tracks: [] });
function Portrait({ u, size = 46 }: { u: CloudUser; size?: number }) {
  return (
    <span className="portrait" style={{ width: size, height: size }}>
      <Art round url={u.avatar} icon={u.name?.[0] || <UserRound />} />
      <AvatarFrame size={size} decor={u.decor?.frame} />
    </span>
  );
}
function Nick({ u }: { u: CloudUser }) {
  return (
    <strong
      style={{
        color: u.profileColor,
        fontFamily: getNicknameFontFamily(u.nicknameFont),
        ...getNicknameEffectStyle(u.nicknameEffect),
      }}
    >
      {u.name || u.username}
    </strong>
  );
}
function People({
  items,
  handles = false,
}: {
  items: CloudUser[];
  handles?: boolean;
}) {
  return (
    <div className="people">
      {items.map((u) => (
        <button key={u.id} onClick={() => openPerson(u.id)}>
          <Portrait u={u} />
          <span className="grow cut">
            <Nick u={u} />
            {handles && <small>@{u.username}</small>}
          </span>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
}
function Return() {
  return (
    <button className="circle" aria-label="Назад" onClick={back}>
      <ChevronLeft />
    </button>
  );
}
export function Friends() {
  const me = auth((s) => s.user),
    f = friends(),
    add = () => go("Поиск друзей");
  useEffect(() => {
    void friends.getState().syncWithDatabase();
  }, []);
  if (!me) return <Return />;
  return (
    <div className="social hub">
      <div className="bar">
        <button aria-label="Мой профиль" onClick={() => openPerson(me.id)}>
          <Portrait u={me} size={44} />
        </button>
        <span className="grow">AURA</span>
        <button aria-label="Добавить друга" className="circle" onClick={add}>
          <UserPlus />
        </button>
      </div>
      {f.incomingRequests.length > 0 && (
        <>
          <h3>Заявки</h3>
          <People items={f.incomingRequests} />
        </>
      )}
      {f.friends.length ? (
        <>
          <h2>Друзья</h2>
          <People items={f.friends} />
        </>
      ) : f.isLoading ? (
        <p>Загружаю друзей…</p>
      ) : (
        <div className="quiet">
          <h2>Здесь пока тихо</h2>
          <p>Добавь друзей, чтобы слушать музыку вместе</p>
          <button className="pill" onClick={add}>
            ＋ Добавить друзей
          </button>
        </div>
      )}
      {f.outgoingRequests.length > 0 && (
        <>
          <h3>Отправленные заявки</h3>
          <People items={f.outgoingRequests} />
        </>
      )}

    </div>
  );
}
export function FindPeople() {
  const [q, type] = useState(""),
    [list, show] = useState<CloudUser[]>([]),
    [hint, say] = useState("");
  useEffect(() => {
    let live = true;
    const term = q.trim().replace(/^@/, "");
    show([]);
    say(term ? "Ищем…" : "Ищите друзей");
    if (!term) return;
    const timer = setTimeout(async () => {
      try {
        const variants = [
          ...new Set([
            term,
            term.toLowerCase(),
            term.toUpperCase(),
            term[0].toUpperCase() + term.slice(1).toLowerCase(),
          ]),
        ];
        const filter = variants
          .map((v) =>
            cloud.pb.filter("(username ~ {:v} || name ~ {:v})", { v }),
          )
          .join(" || ");
        const result = await cloud.pb
          .collection("users")
          .getList(1, 50, {
            filter,
            requestKey: null,
            fields: "id,name,username,avatar,collectionId,collectionName",
          });
        if (!live) return;
        const users = result.items.map((x) => cloud.formatUserRecord(x));
        show(users);
        say(users.length ? "" : "Никого не нашли");
        if (!users.length) return;
        const rows = await cloud.pb
          .collection("playlists")
          .getFullList({
            filter:
              'name = "__aura_user_profile__" && (' +
              users
                .map((x) => cloud.pb.filter("user = {:id}", { id: x.id }))
                .join(" || ") +
              ")",
            fields: "user,tracks_json",
            sort: "+updated",
            requestKey: null,
          });
        if (live)
          show(
            users.map((u) =>
              rows
                .filter((r) => r.user === u.id)
                .reduce(
                  (a, r) =>
                    mergeAccount(
                      a,
                      (Array.isArray(r.tracks_json)
                        ? r.tracks_json[0]
                        : r.tracks_json) || {},
                    ),
                  u,
                ),
            ),
          );
      } catch {
        if (live) say("Не удалось загрузить результаты");
      }
    }, 280);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q]);
  return (
    <div className="social">
      <Return />
      <h2>Добавить в друзья</h2>
      <label className="pill person-search">
        <Search />
        <input
          autoFocus
          placeholder="Введите имя пользователя"
          value={q}
          onChange={(e) => type(e.target.value)}
        />
        {q && (
          <button aria-label="Очистить" onClick={() => type("")}>
            <X />
          </button>
        )}
      </label>
      {hint && (
        <div className="quiet">
          <Users />
          <h3>{hint}</h3>
          {!q && <small>И слушайте музыку вместе</small>}
        </div>
      )}
      <People items={list} handles />
    </div>
  );
}
export function PinButton({ t }: { t: Track }) {
  const me = auth((s) => s.user),
    [busy, wait] = useState(false);
  if (!me) return null;
  const pinned = me.pinnedTrackId === t.id;
  async function toggle() {
    if (!me) return;
    wait(true);
    const url = art(t) || "";
    const patch = {
      pinnedTrackId: pinned ? "" : t.id,
      pinnedTrackTitle: pinned ? "" : t.title,
      pinnedTrackArtist: pinned ? "" : t.artist,
      pinnedTrackCover: !pinned && /^(https?:|data:image)/.test(url) ? url : "",
    };
    try {
      await cloud.saveCloudCustomization(me.id, patch);
      if (auth.getState().user?.id !== me.id) return;
      auth.getState().updateUser(patch);
      back();
      toast(pinned ? "Трек откреплён" : "Трек закреплён в профиле");
    } catch {
      toast("Не удалось сохранить трек");
    } finally {
      wait(false);
    }
  }
  return (
    <button className="item" disabled={busy} onClick={toggle}>
      {pinned ? <PinOff /> : <Pin />}
      {pinned ? "Открепить от профиля" : "Закрепить в профиле"}
    </button>
  );
}
async function playPin(u: CloudUser) {
  const p = player.getState(),
    l = library.getState();
  let t = [
    ...p.queue,
    ...p.history,
    ...l.likedTracks,
    ...l.playlists.flatMap((x) => x.tracks),
  ].find((x) => x.id === u.pinnedTrackId);
  if (!t) {
    const id = u.pinnedTrackId?.match(/^ya_(\d+)$/)?.[1];
    if (id)
      t = {
        id: u.pinnedTrackId!,
        title: u.pinnedTrackTitle!,
        artist: u.pinnedTrackArtist || "",
        album: "",
        originalCoverUrl: u.pinnedTrackCover||null,
        duration: 0,
        filePath: "yandex:" + id,
        customCoverPath: null,
      };
    else {
      const hits =
        (await search(u.pinnedTrackTitle + " " + u.pinnedTrackArtist, "track"))
          .tracks?.results || [];
      t = hits
        .map(mapTrack)
        .find(
          (x: Track) =>
            x.title.toLowerCase() === u.pinnedTrackTitle?.toLowerCase() &&
            x.artist.toLowerCase() === u.pinnedTrackArtist?.toLowerCase(),
        );
    }
  }
  if (!t) return toast("Трек недоступен");
  play([t], 0, "Профиль");
  set({ full: true });
}

function ProfileBackdrop({user}:{user:CloudUser}) {
  const [attempt,retry] = useState(0);
  const bg = user.bgUrl?.trim();
  useEffect(()=>retry(0),[bg,user.banner]);
  const sources = [bg, bg?.replace("i.pinimg.com/originals/","i.pinimg.com/736x/"),user.banner];
  const options = [...new Set(sources.filter(Boolean))];
  const url = options[attempt];
  return url ? <ProfileMedia key={url} className="person-bg" src={url} onError={()=>retry(attempt+1)}/> : null;
}

export function Person({ id }: { id: string }) {
  const me = auth((s) => s.user),
    self = id === me?.id,
    own = useTotals(),
    f = friends(),
    status = f.getFriendshipStatus(id);
  const [profile, show] = useState<CloudUser>(),
    [error, fail] = useState(false),
    [members, list] = useState<CloudUser[]>(),
    [online, mark] = useState(false),
    [hint, toggle] = useState(false),
    [busy, wait] = useState(false),
    [stats, calc] = useState<typeof own>(),
    [revision, reload] = useState(0);
  const sheet = ui((s) => s.sheet);
  const dismiss = useDismiss(back, undefined, sheet);
  useEffect(() => {
    let live = true;
    const refresh = () => {
      if (document.hidden) return;
      getPerson(id)
        .then((user) => {
          if (live) {
            show(prev=>prev?.id===user.id && !user.bgUrl && prev.bgUrl ? {...user,bgUrl:prev.bgUrl} : user);
            fail(false);
          }
        })
        .catch(() => live && fail(true));
      cloud.getUserPresence(id).then((data) => {
        if (live)
          mark(
            !!data?.lastActive &&
              Date.now() - Date.parse(data.lastActive) < 180000,
          );
      });
      if (!self)
        Promise.all([listens(id), cloud.getCloudCustomization(id)])
          .then(([rows,data]) => live && calc(progress(rows,desktopStats(data?.analytics))))
          .catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, 45000);
    if (!self) cloud.getUserFriends(id).then((rows) => live && list(rows));
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [id, revision, self]);
  useEffect(() => {
    if (hint) {
      const timer = setTimeout(() => toggle(false), 2400);
      return () => clearTimeout(timer);
    }
  }, [hint]);
  const u = self ? me : profile,
    totals = self ? own : stats,
    rows = self ? f.friends : members;
  async function action(op: () => Promise<boolean>) {
    wait(true);
    try {
      if (!(await op())) throw Error();
      await friends.getState().syncWithDatabase();
      reload((x) => x + 1);
    } catch {
      toast("Не удалось обновить заявку");
    } finally {
      wait(false);
    }
  }
  if (!u)
    return (
      <>
        <Return />
        <p>{error ? "Профиль недоступен" : "Загружаю профиль…"}</p>
        {error && (
          <button className="wide" onClick={() => reload((x) => x + 1)}>
            Повторить
          </button>
        )}
      </>
    );
  return (
    <div className="social person">
      <ProfileBackdrop key={u.id} user={u} />
      <div className="person-hero">
        {u.banner && <ProfileMedia src={u.banner} className="person-cover" />}
        <BannerDecor decor={u.decor?.banner} />
      </div>
      <Return />
      <div className="person-pic">
        <Portrait u={u} size={80} />
      </div>
      <div className="identity">
        <Nick u={u} />
        {totals && (
          <LevelShield level={economyFor(totals, 0).level} size={30} />
        )}
        <BadgeRow className="name-badge" decor={u.decor} />
        <button
          className="presence"
          aria-label="Активность"
          onClick={() => toggle(!hint)}
        >
          {self || online ? <Smartphone /> : <UserRoundX />}
          {hint && <span>{self || online ? "В сети" : "Не в сети"}</span>}
        </button>
      </div>
      <p>@{u.username}</p>
      {u.bio && <p className="about">{u.bio}</p>}
      <button
        className="friend-count"
        onClick={() => set({ sheet: "Список друзей" })}
      >
        <Users />
        {rows?.length ?? "…"} · Друзья
      </button>
      {u.pinnedTrackId && (
        <button
          className="pinned"
          onClick={() => playPin(u).catch(() => toast("Трек недоступен"))}
        >
          <Art round url={u.pinnedTrackCover} />
          <span className="grow cut">
            {u.pinnedTrackTitle}
            <small>{u.pinnedTrackArtist}</small>
          </span>
          <Play />
        </button>
      )}
      {self ? (
        <button className="wide primary" onClick={() => go("Профиль")}>
          Редактировать
        </button>
      ) : status === "friends" ? (
        <div className="wide">В друзьях</div>
      ) : status === "incoming" ? (
        <>
          <button
            className="wide primary"
            disabled={busy}
            onClick={() => action(() => cloud.acceptFriendRequest(id))}
          >
            Принять заявку
          </button>
          <button
            className="wide"
            disabled={busy}
            onClick={() => action(() => cloud.rejectFriendRequest(id))}
          >
            Отклонить
          </button>
        </>
      ) : status === "outgoing" ? (
        <button
          className="wide"
          disabled={busy}
          onClick={() => action(() => cloud.cancelOutgoingRequest(id))}
        >
          Отменить заявку
        </button>
      ) : (
        <button
          className="wide primary"
          disabled={busy}
          onClick={() => action(() => cloud.sendFriendRequest(id))}
        >
          <UserPlus />
          Добавить в друзья
        </button>
      )}
      {sheet === "Список друзей" && (
        <div className="overlay" onClick={e=>dismissTap(e,back)}>
          <section
            className="sheet"
            role="dialog"
            aria-label="Друзья"
            {...dismiss}
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Друзья</h2>
            {!rows ? (
              <p>Загрузка…</p>
            ) : rows.length ? (
              <People items={rows} handles />
            ) : (
              <p>Друзей пока нет</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
