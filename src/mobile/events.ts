import { useEffect, useState } from "react";
import { pocketBaseService as cloud } from "../services/PocketBaseService";
import { auth } from "./core";
import { type ListeningEvent } from "../utils/listeningTotals";
export type EventRow = ListeningEvent & { at: number };
export const stamp = (x: ListeningEvent) =>
  Number(x.device_info?.match(/\|at=(\d+)/)?.[1]) ||
  Date.parse(x.created || "") ||
  0;
export function useEvents() {
  const id = auth((s) => s.user?.id);
  const [rows, update] = useState<EventRow[]>([]);
  useEffect(() => {
    let alive = true,
      remote: ListeningEvent[] = [];
    function refresh() {
      const history: ListeningEvent[] = JSON.parse(
        localStorage.getItem("mobile-listens-" + (id || "guest")) || "[]",
      );
      const seen = new Set(remote.map(stamp));
      if (alive)
        update(
          [...remote, ...history.filter((x) => !seen.has(stamp(x)))]
            .filter((x) => x.track_id !== "__aura_user_card__")
            .map((x) => ({ ...x, at: stamp(x) })),
        );
    }
    refresh();
    if (id)
      cloud.pb
        .collection("wave_analytics")
        .getFullList({
          filter: cloud.pb.filter("user = {:id}", { id }),
          requestKey: null,
        })
        .then((list) => {
          remote = list;
          refresh();
        })
        .catch(() => {});
    window.addEventListener("aura-listen", refresh);
    return () => {
      alive = false;
      window.removeEventListener("aura-listen", refresh);
    };
  }, [id]);
  return rows;
}
