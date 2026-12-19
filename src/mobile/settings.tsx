import { useEffect, useState } from "react";
import {
  ChevronRight,
  Pencil,
  KeyRound,
  ChartColumn,
  Palette,
  Database,
  Shield,
  Paintbrush,
  Check,
  Plus,
  User,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  auth,
  back,
  cache,
  change,
  go,
  prefs,
  run,
  toast,
  type Route,
} from "./core";
import { Art, Header, Tabs } from "./common";
import { Switch } from "./looks";
import { useSettingsStore } from "../store/usePlayerStore";
import { pocketBaseService as cloud } from "../services/PocketBaseService";
import {
  getNicknameFontFamily,
  getNicknameEffectStyle,
  NICKNAME_FONTS,
  NICKNAME_EFFECTS,
  PROFILE_COLORS,
} from "../utils/profileStyles";
import { pickImage } from "../utils/mediaPicker";
import { type CloudUser } from "../store/useAuthStore";
import { totalsFromEvents } from "../utils/listeningTotals";
import { economyFor } from "../utils/levels";
import { useEvents } from "./events";
import {
  adminService as admin,
  type UserDetails,
  type Announcement,
  type StaffRow,
} from "../services/AdminService";

function ProfileCard({
  u,
  edit = false,
}: {
  u?: CloudUser | null;
  edit?: boolean;
}) {
  return (
    <div
      className="profile panel"
      style={{
        backgroundImage:
          'linear-gradient(transparent,var(--surface)),url("' +
          (u?.banner || u?.bgUrl || "") +
          '")',
      }}
    >
      <div className="bar">
        <Art round url={u?.avatar} icon={u?.name?.[0] || <User />} />
        <span className="grow cut">
          <strong
            style={{
              color: u?.profileColor,
              fontFamily: getNicknameFontFamily(u?.nicknameFont),
              ...getNicknameEffectStyle(u?.nicknameEffect),
            }}
          >
            {u?.name || u?.username || "Гость"}
          </strong>
          {u && (
            <small>
              @{u.username} {u.accountNumber ? " · #" + u.accountNumber : ""}
            </small>
          )}
          {u?.created && (
            <small>{new Date(u.created).toLocaleDateString("ru")}</small>
          )}
        </span>
      </div>
      <p>{u?.status || u?.bio}</p>
      {!edit && (
        <button
          className="wide primary"
          onClick={() => go(u ? "Профиль" : "Аккаунт")}
        >
          <Pencil />
          {u ? "Изменить" : "Войти в Aura"}
        </button>
      )}
    </div>
  );
}
export function Settings() {
  const user = auth((s) => s.user),
    [staff, allow] = useState(false),
    totals = totalsFromEvents(useEvents()),
    level = economyFor(totals, 0);
  useEffect(() => {
    allow(false);
    if (user)
      cloud.pb
        .collection("aura_staff")
        .getFirstListItem(cloud.pb.filter("user = {:id}", { id: user.id }))
        .then((x) => allow(["admin", "owner"].includes(x.role)))
        .catch(() => {});
  }, [user?.id]);
  const list = (items: [Route, typeof Pencil][]) => (
    <div className="panel">
      {items.map(([name, I]) => (
        <button key={String(name)} className="item" onClick={() => go(name)}>
          <I />
          <span className="grow">{String(name)}</span>
          <ChevronRight />
        </button>
      ))}
    </div>
  );
  return (
    <>
      <ProfileCard u={user} />
      <div className="panel item">
        <b className="primary circle">{level.level}</b>
        <span className="grow">
          {totals.plays} прослушиваний
          <progress max={1} value={level.progress} />
        </span>
      </div>
      <p>Профиль</p>
      {list([
        ["Аккаунт", KeyRound],
        ["Статистика", ChartColumn],
      ])}
      <p>Приложение</p>
      {list([
        ["Вид", Palette],
        ["Кастомизация", Paintbrush],
        ["Кэш", Database],
      ])}
      {staff && list([["Админка", Shield]])}
    </>
  );
}
export function Profile() {
  const [u, edit] = useState<CloudUser>(auth.getState().user!),
    [saving, busy] = useState(false);
  if (!u) return null;
  return (
    <>
      <Header title="Профиль" />
      <ProfileCard u={u} edit />
      <p>Изображения</p>
      <div className="panel">
        {(["avatar", "banner", "bgUrl"] as const).map((k, i) => (
          <div className="item" key={k}>
            <button
              className="grow track"
              onClick={() =>
                run(async () => {
                  const v = await pickImage(i ? 960 : 420, 0.76);
                  if (v?.startsWith("data:image/")) edit({ ...u, [k]: v });
                })
              }
            >
              <Art url={u[k]} round={!i} />
              {["Аватар", "Баннер", "Фон профиля"][i]}
            </button>
            {u[k] && (
              <button onClick={() => edit({ ...u, [k]: "" })}>Снять</button>
            )}
          </div>
        ))}
      </div>
      <p>Цвет профиля</p>
      <div className="chips">
        {PROFILE_COLORS.map((c) => (
          <button
            key={c.id}
            aria-label={c.label}
            className="circle"
            style={{ backgroundColor: c.value }}
            onClick={() => edit({ ...u, profileColor: c.value })}
          >
            {(u.profileColor || "") === c.value && <Check />}
          </button>
        ))}
      </div>
      {(
        [
          "name",
          "username",
          "status",
          "bio",
          "telegram",
          "discord",
          "website",
        ] as const
      ).map((k, i) => (
        <label key={k}>
          <p>
            {
              [
                "Никнейм",
                "Юзернейм",
                "Статус",
                "О себе",
                "Telegram",
                "Discord",
                "Ссылка",
              ][i]
            }
          </p>
          <input
            className="box"
            value={u[k] || ""}
            onChange={(e) => edit({ ...u, [k]: e.target.value })}
          />
        </label>
      ))}
      <p>Шрифт</p>
      <div className="rail">
        {NICKNAME_FONTS.map((f) => (
          <button
            className="pill"
            style={{ fontFamily: getNicknameFontFamily(f.id) }}
            key={f.id}
            onClick={() => edit({ ...u, nicknameFont: f.id })}
          >
            {u.nicknameFont === f.id && <Check />}
            {f.label}
          </button>
        ))}
      </div>
      <p>Эффект</p>
      <div className="rail">
        {NICKNAME_EFFECTS.map((f) => (
          <button
            className="pill"
            key={f.id}
            onClick={() => edit({ ...u, nicknameEffect: f.id })}
          >
            <span style={getNicknameEffectStyle(f.id)}>{f.label}</span>
            {u.nicknameEffect === f.id && <Check />}
          </button>
        ))}
      </div>
      <button
        className="wide primary"
        disabled={saving}
        onClick={() =>
          run(async () => {
            busy(true);
            try {
              const result = await cloud.updateProfile(u);
              if (result.success && "record" in result) back();
              else toast("Сохранено локально. Проверь синхронизацию");
            } finally {
              busy(false);
            }
          })
        }
      >
        Сохранить
      </button>
    </>
  );
}
export function Account() {
  const a = auth(),
    music = useSettingsStore(),
    [reg, register] = useState(false),
    [code, device] = useState(""),
    [busy, wait] = useState(false);
  return (
    <>
      <Header title="Аккаунт" />
      {a.user ? (
        <>
          <h2>{a.user.name}</h2>
          <p>{a.syncStatus}</p>
          <button className="wide" onClick={() => run(() => cloud.syncAll())}>
            Синхронизировать
          </button>
          <button
            className="wide red"
            onClick={() => {
              cloud.logout();
              back();
            }}
          >
            Выйти
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              v = (k: string) => String(f.get(k));
            wait(true);
            run(async () => {
              try {
                const r = reg
                  ? await cloud.register(
                      v("login"),
                      v("password"),
                      v("confirm"),
                      v("name"),
                    )
                  : await cloud.login(v("login"), v("password"));
                if (r.success) back();
                else toast(r.error || "Ошибка входа");
              } finally {
                wait(false);
              }
            });
          }}
        >
          <Tabs
            items={["Вход", "Регистрация"]}
            value={reg ? "Регистрация" : "Вход"}
            on={(x) => register(x === "Регистрация")}
          />
          {reg && (
            <input required className="box" name="name" placeholder="Имя" />
          )}
          <input
            className="box"
            required
            name="login"
            autoCapitalize="none"
            placeholder={reg ? "Почта" : "Почта или логин"}
          />
          <input
            className="box"
            required
            name="password"
            placeholder="Пароль"
            type="password"
          />
          {reg && (
            <input
              className="box"
              required
              type="password"
              name="confirm"
              placeholder="Повтори пароль"
            />
          )}
          <button className="primary wide" disabled={busy}>
            {reg ? "Создать аккаунт" : "Войти"}
          </button>
        </form>
      )}
      <h2>Яндекс Музыка</h2>
      {music.yandexToken ? (
        <button
          className="wide"
          onClick={() => {
            device("");
            music.setYandexToken(null);
          }}
        >
          Отключить
        </button>
      ) : (
        <>
          <button
            className="wide"
            onClick={() =>
              run(async () => {
                const r = await invoke<{ user_code: string }>(
                  "start_yandex_oauth",
                );
                device(r.user_code);
                await openUrl(
                  "https://oauth.yandex.ru/device?user_code=" +
                    encodeURIComponent(r.user_code),
                );
              })
            }
          >
            Подключить
          </button>
          {code && <p>Код для oauth.yandex.ru/device · {code}</p>}
        </>
      )}
    </>
  );
}
const fmt = (n: number) =>
  n < 1024
    ? n + " Б"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " КБ"
      : (n / 1048576).toFixed(1) + " МБ";
export function Storage() {
  const p = prefs(),
    [bytes, size] = useState([0, 0, 0]),
    [selected, select] = useState([false, true, true]),
    [busy, wait] = useState(false);
  const boxes = ["aura-covers", "aura-lyrics"];
  async function refresh() {
    const stats = await cache
      .getState()
      .getCacheStats()
      .catch(() => ({ total_bytes: 0 }));
    const sizes = [stats.total_bytes];
    for (const name of boxes) {
      let n = 0;
      if (window.caches) {
        const b = await caches.open(name);
        for (const request of await b.keys()) {
          const r = await b.match(request);
          if (r) n += (await r.blob()).size;
        }
      }
      sizes.push(n);
    }
    size(sizes);
  }
  useEffect(() => {
    run(refresh);
  }, []);
  const total = bytes.reduce((a, b) => a + b),
    amount = bytes.reduce((a, b, i) => a + (selected[i] ? b : 0), 0);
  return (
    <>
      <Header title="Кэш" />
      <div
        className="ring"
        style={{
          background:
            "conic-gradient(var(--ink) " +
            (p.limit
              ? (100 * bytes[0]) / (p.limit * 1024 ** 3)
              : total
                ? 100
                : 0) +
            "%,var(--surface) 0)",
        }}
      >
        <div>{fmt(total)}</div>
      </div>
      {["Сохранённые треки", "Обложки", "Тексты"].map((k, i) => (
        <label className="item" key={k}>
          <input
            type="checkbox"
            checked={selected[i]}
            onChange={() => select(selected.map((v, j) => (i === j ? !v : v)))}
          />
          <span className="grow">
            {k}
            <progress value={bytes[i]} max={total || 1} />
          </span>
          <small>{fmt(bytes[i])}</small>
        </label>
      ))}
      <div className="panel">
        <label className="item">
          Лимит аудио
          <select
            value={p.limit}
            onChange={(e) => change({ limit: +e.target.value })}
          >
            {[0, 1, 2, 5, 10, 20].map((v) => (
              <option key={v} value={v}>
                {v ? v + " ГБ" : "Без лимита"}
              </option>
            ))}
          </select>
        </label>
        <div className="item">Память устройства</div>
        <Switch
          label="Автокэш"
          value={p.auto}
          on={(auto) => change({ auto })}
        />
        <Switch
          label="Автокэш по мобильной сети"
          value={p.mobile}
          on={(mobile) => change({ mobile })}
        />
      </div>
      <button
        disabled={!amount || busy}
        className="wide primary"
        onClick={() =>
          run(async () => {
            wait(true);
            try {
              if (selected[0]) await cache.getState().clearCache();
              for (const [i, name] of boxes.entries())
                if (selected[i + 1]) await window.caches?.delete(name);
              await refresh();
            } finally {
              wait(false);
            }
          })
        }
      >
        Очистить {fmt(amount)}
      </button>
    </>
  );
}
export function Admin() {
  const [staff, roles] = useState<StaffRow[]>([]),
    [users, show] = useState<CloudUser[]>([]),
    [person, detail] = useState<UserDetails>(),
    [notes, news] = useState<Announcement[]>([]),
    [q, type] = useState(""),
    [reason, comment] = useState(""),
    [amount, grant] = useState(0),
    [stats, info] = useState(""),
    [password, reveal] = useState("");
  const me = staff.find((x) => x.user.id === auth.getState().user?.id);
  async function refresh() {
    roles(await admin.listStaff());
    news(await admin.listAnnouncements());
  }
  useEffect(() => {
    run(refresh);
  }, []);
  const u = person?.user,
    m = person?.moderation,
    role = staff.find((x) => x.user.id === u?.id);
  function act(label: string, fn: () => Promise<unknown>) {
    if (u && confirm(label + " · " + u.username + "?"))
      run(async () => {
        await fn();
        detail(await admin.userDetails(u));
        await refresh();
        toast("Готово");
      });
  }
  return (
    <>
      <Header title="Админка" />
      {me && (
        <>
          <button
            className="wide"
            onClick={() =>
              run(async () => {
                const r = await admin.stats();
                info(
                  r.totalUsers +
                    " пользователей · онлайн " +
                    r.onlineNow +
                    " · " +
                    r.plays +
                    " прослушиваний",
                );
              })
            }
          >
            Статистика сервиса
          </button>
          {stats}
          <form
            className="bar"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                show(await admin.searchUsers(q));
                detail(undefined);
                reveal("");
              });
            }}
          >
            <input
              className="box"
              value={q}
              onChange={(e) => type(e.target.value)}
              placeholder="Пользователь"
            />
            <button className="pill">Найти</button>
          </form>
          {person && u ? (
            <>
              <h2>
                {u.name} · @{u.username}
              </h2>
              <p>{person.plays} прослушиваний</p>
              <input
                className="box"
                placeholder="Причина"
                value={reason}
                onChange={(e) => comment(e.target.value)}
              />
              <button
                className="wide"
                onClick={() =>
                  act("Сменить статус блокировки", () =>
                    admin.setModeration(u.id, { banned: !m?.banned, reason }),
                  )
                }
              >
                {m?.banned ? "Разблокировать" : "Заблокировать"}
              </button>
              <button
                className="wide"
                onClick={() =>
                  act("Изменить видимость", () =>
                    admin.setModeration(u.id, { hidden: !m?.hidden, reason }),
                  )
                }
              >
                {m?.hidden ? "Показать профиль" : "Скрыть профиль"}
              </button>
              <label className="item">
                Acoin
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => grant(+e.target.value)}
                />
                <button
                  disabled={amount <= 0}
                  onClick={() =>
                    act("Начислить " + amount, () =>
                      admin.grant(u.id, amount, reason),
                    )
                  }
                >
                  Начислить
                </button>
              </label>
              {me.role === "owner" && role?.role !== "owner" && (
                <button
                  className="wide"
                  onClick={() =>
                    act("Изменить права", () =>
                      role ? admin.removeStaff(role.id) : admin.addStaff(u.id),
                    )
                  }
                >
                  {role ? "Снять администратора" : "Назначить администратором"}
                </button>
              )}
              <button
                className="wide"
                onClick={() =>
                  act("Сбросить пароль", async () =>
                    reveal((await admin.resetPassword(u.id)).password),
                  )
                }
              >
                Сбросить пароль
              </button>
              {password && <input className="box" readOnly value={password} />}
              <button
                className="wide"
                onClick={() => {
                  detail(undefined);
                  reveal("");
                }}
              >
                К списку
              </button>
            </>
          ) : (
            users.map((x) => (
              <button
                key={x.id}
                className="item"
                onClick={() =>
                  run(async () => detail(await admin.userDetails(x)))
                }
              >
                {x.name} @{x.username}
              </button>
            ))
          )}
          <h2>Объявления</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              if (confirm("Опубликовать объявление?"))
                run(async () => {
                  await admin.createAnnouncement({
                    title: String(data.get("title")),
                    body: String(data.get("body")),
                    kind: "banner",
                    link: "",
                  });
                  await refresh();
                });
            }}
          >
            <input
              className="box"
              required
              name="title"
              placeholder="Заголовок"
            />
            <textarea required name="body" placeholder="Текст" />
            <button className="wide">
              <Plus />
              Опубликовать
            </button>
          </form>
          {notes.map((x) => (
            <Switch
              key={x.id}
              label={x.title}
              value={x.active}
              on={(v) =>
                run(async () => {
                  await admin.setAnnouncementActive(x.id, v);
                  await refresh();
                })
              }
            />
          ))}
        </>
      )}
    </>
  );
}
