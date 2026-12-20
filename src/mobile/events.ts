import { useEffect } from "react";
import { create } from "zustand";
import { pocketBaseService as cloud } from "../services/PocketBaseService";
import { auth } from "./core";
import { type ListeningEvent } from "../utils/listeningTotals";
export type EventRow = ListeningEvent & { at: number };
export const stamp = (x: ListeningEvent) =>
  Number(x.device_info?.match(/\|at=(\d+)/)?.[1]) ||
  Date.parse(x.created || "") ||
  0;
const state = create<{ owner: string; rows: EventRow[]; status: string }>(
  () => ({ owner: "", rows: [], status: "" }),
);
const empty: EventRow[] = [];
export function useEvents() {
  const id = auth((s) => s.user?.id) || "guest";
  return state((s) => (s.owner === id ? s.rows : empty));
}
export const useSyncStatus = () => state((s) => s.status);
export const refreshStats = () =>
  window.dispatchEvent(new Event("aura-refresh"));
export function useMobileSync() {
  const id = auth((s) => s.user?.id);
  useEffect(() => {
    const owner = id || "guest",
      key = "mobile-listens-" + owner;
    let alive = true,
      loading = false,
      remote: ListeningEvent[] = [];
    const history = (): (ListeningEvent & {
      pending?: boolean;
      user?: string;
    })[] => JSON.parse(localStorage.getItem(key) || "[]");
    function render() {
      if (!alive) return;
      const seen = new Set(remote.map(stamp).filter(Boolean));
      state.setState({
        owner,
        rows: [...remote, ...history().filter((x) => !seen.has(stamp(x)))].map(
          (x) => ({ ...x, at: stamp(x) }),
        ),
      });
    }
    let revision = 0;
    const profile = async () => {
      if (!id) return;
      const version = ++revision;
      const [profile, record] = await Promise.all([
        cloud.getCloudCustomization(id, true).catch(() => undefined),
        cloud.pb
          .collection("users")
          .getOne(id, { requestKey: null })
          .catch(() => null),
      ]);
      if (profile === undefined && !record)
        throw new Error("Профиль недоступен");
      const data = profile || {};
      if (version !== revision) return;
      if (!alive || !data || auth.getState().user?.id !== id) return;
      const keys = [
        "bgUrl",
        "nicknameFont",
        "nicknameEffect",
        "profileColor",
        "bio",
        "status",
        "discord",
        "telegram",
        "website",
        "decor",
      ];
      const base = record ? cloud.formatUserRecord(record) : undefined;
      const link =
        typeof data.avatar === "string" &&
        /^https?:/.test(data.avatar) &&
        !data.avatar.includes("/api/files/_pb_users_auth_/") &&
        !data.avatar.includes("/api/files/users/");
      auth.getState().updateUser({
        ...Object.fromEntries(
          keys.filter((k) => k in data).map((k) => [k, data[k]]),
        ),
        name: base?.name,
        username: base?.username,
        avatar: link
          ? data.avatar
          : base?.avatar ||
            data.avatar ||
            (record && profile !== undefined ? "" : undefined),
        banner: "banner" in data ? data.banner || "" : base?.banner,
      });
    };
    let queued = 0;
    function onProfile() {
      clearTimeout(queued);
      queued = window.setTimeout(() => profile().catch(() => {}), 250);
    }
    window.addEventListener("aura-profile-refresh", onProfile);
    async function refresh() {
      if (!id || loading || document.hidden) return;
      loading = true;
      state.setState({ status: "Синхронизация…" });
      const events = async () => {
        const api = cloud.pb.collection("wave_analytics");
        const list = await api.getFullList({
          filter: cloud.pb.filter(
            'user = {:id} && track_id != "__aura_user_card__"',
            { id },
          ),
          fields:
            "id,track_id,title,artist,listened_seconds,total_duration,is_completed,is_skipped,created,device_info",
          batch: 500,
          requestKey: null,
        });
        if (!alive) return;
        remote = list;
        render();
        const seen = new Set(remote.map(stamp));
        for (const { pending, ...event } of history()) {
          if (!alive || auth.getState().user?.id !== id) return;
          if (!pending || event.user !== id) continue;
          if (!seen.has(stamp(event)))
            await api.create(event, { requestKey: null });
          localStorage.setItem(
            key,
            JSON.stringify(
              history().map((x) =>
                stamp(x) === stamp(event) ? { ...x, pending: false } : x,
              ),
            ),
          );
        }
      };
      const results = await Promise.allSettled([profile(), events()]);
      if (alive)
        state.setState({
          status: results.some((x) => x.status === "rejected")
            ? "Не всё синхронизировано · повторить"
            : "Обновлено в " + new Date().toLocaleTimeString("ru"),
        });
      loading = false;
    }
    state.setState({ status: "" });
    render();
    void refresh();
    const timer = setInterval(refresh, 180000);
    window.addEventListener("aura-listen", render);
    window.addEventListener("online", refresh);
    window.addEventListener("aura-refresh", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      clearTimeout(queued);
      window.removeEventListener("aura-profile-refresh", onProfile);
      clearInterval(timer);
      window.removeEventListener("aura-listen", render);
      window.removeEventListener("online", refresh);
      window.removeEventListener("aura-refresh", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [id]);
}
