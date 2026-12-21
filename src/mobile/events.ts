import {
  mergeAccount,
  listens,
  summary,
  lastTotals,
  cacheKey,
} from "./accountData";
import type { ListenStats } from "../utils/levels";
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
const state = create<{
  totals?: ListenStats;
  owner: string;
  rows: EventRow[];
  status: string;
}>(() => ({ owner: "", rows: [], status: "" }));
const empty: EventRow[] = [];
export function useEvents() {
  const id = auth((s) => s.user?.id) || "guest";
  return state((s) => (s.owner === id ? s.rows : empty));
}
export function useTotals() {
  const owner = auth((s) => s.user?.id) || "guest";
  return state((s) => (s.owner === owner ? s.totals : undefined));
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
      confirmed = false,
      loading = false,
      remote: ListeningEvent[] = [];
    const history = (): (ListeningEvent & {
      pending?: boolean;
      user?: string;
    })[] => JSON.parse(localStorage.getItem(key) || "[]");
    function render() {
      if (!alive) return;
      const seen = new Set(remote.map(stamp).filter(Boolean));
      const rows = [
        ...remote,
        ...history().filter((x) => !seen.has(stamp(x))),
      ].map((x) => ({ ...x, at: stamp(x) }));
      const saved = lastTotals(owner);
      const totals = !id || remote.length ? summary(rows) : saved?.plays ? saved : fallback || (confirmed ? summary(rows) : saved);
      if (id && confirmed && totals?.plays)
        try {
          localStorage.setItem(cacheKey(owner), JSON.stringify(totals));
        } catch {}
      state.setState({ owner, rows, totals });
    }
    let revision = 0;
    let fallback: ListenStats | undefined;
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
      const current = auth.getState().user!;
      const base = record ? cloud.formatUserRecord(record) : current;
      if (!remote.length && data.analytics?.totalPlays) {
        fallback = {
          plays: data.analytics.totalPlays,
          seconds: data.analytics.totalSeconds || 0,
          completed: data.analytics.completedPlays || 0,
        };
        render();
      }
      const next = mergeAccount(base, data);
      if (record && profile !== undefined && !next.avatar) next.avatar = "";
      auth.getState().updateUser(next);
      if (profile === undefined || !record)
        throw Error("Профиль обновлён частично");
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
        const list = await listens(id);
        if (!alive) return;
        if (!list.length && (lastTotals(id)?.seconds || remote.length))
          throw Error("Нет истории");
        confirmed = true;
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
    const timer = setInterval(refresh, 60000);
    let unsub: (() => void) | undefined;
    let delay = 0;
    if (id)
      cloud.pb
        .collection("wave_analytics")
        .subscribe(
          "*",
          (e) => {
            if (e.record.user !== id) return;
            clearTimeout(delay);
            delay = window.setTimeout(refresh, 1200);
          },
          { filter: cloud.pb.filter("user = {:id}", { id }) },
        )
        .then((fn) => {
          if (alive) unsub = fn;
          else fn();
        })
        .catch(() => {});

    window.addEventListener("aura-listen", render);
    window.addEventListener("online", refresh);
    window.addEventListener("aura-refresh", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      clearTimeout(queued);
      window.removeEventListener("aura-profile-refresh", onProfile);
      clearInterval(timer);
      clearTimeout(delay);
      unsub?.();
      window.removeEventListener("aura-listen", render);
      window.removeEventListener("online", refresh);
      window.removeEventListener("aura-refresh", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [id]);
}
