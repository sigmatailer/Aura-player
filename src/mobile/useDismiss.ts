import { useEffect, useRef } from "react";

export function useDismiss(
  close: () => void,
  horizontal?: (dx: number) => void,
  key?: string | null,
) {
  const start = useRef<number[]>([]),
    frame = useRef(0),
    timer = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      start.current = [];
      timer.current = 0;
    },
    [key],
  );
  function finish(el: HTMLElement, exit = false) {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    start.current = [];
    const ms = document.documentElement.classList.contains("still")
      ? 0
      : exit
        ? 265
        : 300;
    el.style.transition = "transform " + ms + "ms cubic-bezier(.22,.74,.24,1)";
    el.style.transform = exit ? "translate3d(0,102%,0)" : "";
    if (exit) {
      el.style.pointerEvents = "none";
      timer.current = window.setTimeout(() => {
        timer.current = 0;
        close();
      }, ms);
    }
  }
  return {
    onTouchStart(e: React.TouchEvent<HTMLElement>) {
      if (timer.current) return;
      const t = e.touches[0],
        el = e.currentTarget;
      start.current =
        e.touches.length !== 1 ||
        (e.target as Element).closest("input,.lyrics,textarea") ||
        el.scrollTop > 0
          ? []
          : [t.clientX, t.clientY, performance.now()];
    },
    onTouchMove(e: React.TouchEvent<HTMLElement>) {
      if (!start.current.length) return;
      const t = e.touches[0],
        el = e.currentTarget,
        dy = t.clientY - start.current[1];
      if (el.scrollTop > 1 || e.touches.length !== 1) return finish(el);
      if (dy <= 0 || dy < Math.abs(t.clientX - start.current[0])) {
        if (!el.style.transform) return;
      }
      start.current[3] = Math.max(0, dy);
      if (frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        el.style.animation = "none";
        el.style.transition = "none";
        el.style.transform = "translate3d(0," + start.current[3] + "px,0)";
      });
    },
    onTouchCancel(e: React.TouchEvent<HTMLElement>) {
      finish(e.currentTarget);
    },
    onTouchEnd(e: React.TouchEvent<HTMLElement>) {
      if (!start.current.length) return;
      const t = e.changedTouches[0],
        dx = t.clientX - start.current[0],
        dy = t.clientY - start.current[1],
        dt = performance.now() - start.current[2];
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) horizontal?.(dx);
      if (start.current.length > 3 || dy > 36)
        finish(
          e.currentTarget,
          dy > Math.abs(dx) && (dy > 86 || (dy > 36 && dt < 200)),
        );
    },
  };
}
