import { useLayoutEffect, useRef, type RefObject } from "react";
import { ui, back, prefs } from "./core";

export function useSwipeBack(
  main: RefObject<HTMLElement | null>,
  stack: unknown[],
  blocked: boolean,
) {
  const pages = useRef(new Map<number, { view: HTMLElement; top: number }>());
  // Keep inert previews only. Mounting a second live page would repeat network requests.
  useLayoutEffect(
    () =>
      ui.subscribe((state, old) => {
        if (state.stack === old.stack) return;
        const depth = state.stack.length;
        for (const key of pages.current.keys())
          if (key >= depth || key < depth - 3) pages.current.delete(key);
        const node = main.current;
        if (depth <= old.stack.length || !node) return;
        const view = node.cloneNode(true) as HTMLElement;
        view.inert = true;
        view.className = "back-preview";
        view
          .querySelectorAll("video,audio,iframe,script,input[type=password]")
          .forEach((el) => el.remove());
        pages.current.set(depth - 1, { view, top: node.scrollTop });
      }),
    [main],
  );

  useLayoutEffect(() => {
    const node = main.current!;
    if (blocked || stack.length < 2) return;
    const page = pages.current.get(stack.length - 1);
    let x = 0,
      y = 0,
      startTime = 0,
      width = 0,
      dx = 0,
      tracking = false,
      drag = false,
      settling = false,
      frame = 0,
      timer = 0;
    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      clearTimeout(timer);
      page?.view.remove();
      node.classList.remove("back-drag");
      node.style.removeProperty("transition");
      node.style.removeProperty("transform");
      tracking = drag = settling = false;
    }
    function draw() {
      frame = 0;
      node.style.transform = "translate3d(" + dx + "px,0,0)";
      if (page)
        page.view.style.transform =
          "translate3d(" + (dx - width) * 0.24 + "px,0,0)";
    }
    function start(e: TouchEvent) {
      if (settling) return;
      if (e.touches.length !== 1) {
        reset();
        return;
      }
      const t = e.touches[0];
      width = node.clientWidth;
      tracking =
        t.clientX <= Math.max(36, width * 0.13) &&
        !(e.target as Element).closest(
          "input,textarea,[role=slider],[contenteditable=true]",
        );
      x = t.clientX;
      y = t.clientY;
      startTime = e.timeStamp;
      dx = 0;
    }
    function move(e: TouchEvent) {
      if (!tracking) return;
      const t = e.touches[0],
        distance = t.clientX - x,
        vertical = Math.abs(t.clientY - y);
      if (!drag) {
        if (Math.max(Math.abs(distance), vertical) < 6) return;
        if (distance < vertical * 1.35 || !e.cancelable) {
          tracking = false;
          return;
        }
        drag = true;
        node.classList.add("back-drag");
        if (page) {
          page.view.style.transition = "none";
          node.before(page.view);
          page.view.scrollTop = page.top;
        }
      }
      if (e.cancelable) e.preventDefault();
      dx = Math.min(width, Math.max(0, distance));
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function end(e: TouchEvent) {
      tracking = false;
      if (!drag || settling) return;
      settling = true;
      cancelAnimationFrame(frame);
      const commit =
        e.type === "touchend" &&
        (dx > width * 0.32 ||
          (dx > 40 && dx / Math.max(1, e.timeStamp - startTime) > 0.5));
      const ms = prefs.getState().motion
        ? Math.round(145 + 120 * (commit ? 1 - dx / width : dx / width))
        : 0;
      node.style.transition =
        "transform " + ms + "ms cubic-bezier(.22,.7,.25,1)";
      if (page) page.view.style.transition = node.style.transition;
      dx = commit ? width : 0;
      draw();
      timer = window.setTimeout(() => {
        reset();
        if (commit && ui.getState().stack === stack) {
          node.classList.add("back-restored");
          back();
          requestAnimationFrame(() =>
            requestAnimationFrame(() => node.classList.remove("back-restored")),
          );
        }
      }, ms);
    }
    node.addEventListener("touchstart", start, { passive: true });
    node.addEventListener("touchmove", move, { passive: false });
    node.addEventListener("touchend", end);
    node.addEventListener("touchcancel", end);
    return () => {
      reset();
      node.removeEventListener("touchstart", start);
      node.removeEventListener("touchmove", move);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", end);
    };
  }, [main, stack, blocked]);
}
