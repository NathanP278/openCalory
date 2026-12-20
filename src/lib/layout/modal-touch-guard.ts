import { isTextEntryElement } from "./text-entry";

/**
 * Keeps touch scrolling inside open popups and off the page behind them.
 *
 * CSS alone can't do this on iOS. In a Home Screen app `overflow: hidden` on
 * the root is unreliable (WebKit bug 259568), and while the on-screen keyboard
 * is up WebKit turns page scrolling back on regardless (it enables the main
 * scroll view whenever an input view is docked). On a device that meant a
 * swipe in the food search sheet moved the page behind it instead of the
 * results, but only with the keyboard open.
 *
 * Each one-finger gesture that starts while a popup is open is decided on its
 * first move:
 * - On a list that can move that way, with no keyboard: the browser scrolls
 *   it as usual.
 * - With the keyboard up (a text field has focus): the page is held and the
 *   nearest list under the finger is scrolled here instead, with momentum,
 *   so the result doesn't depend on which scroller iOS hands the swipe to.
 * - Anywhere else (header, backdrop, a list already at its end): nothing
 *   scrolls.
 * Taps are untouched, except a tap that stops a fling, which doesn't click.
 */

const MODAL_SELECTOR = '[aria-modal="true"], dialog[open]';
const SCROLLABLE_OVERFLOW = /(auto|scroll|overlay)/;
// UIScrollView's normal deceleration, per millisecond.
const DECELERATION_PER_MS = 0.998;
const FLING_MIN_PX_PER_MS = 0.1;
const FLING_STOP_PX_PER_MS = 0.02;
const VELOCITY_WINDOW_MS = 100;
// Long enough for the click that follows the tap which stopped a fling.
const SWALLOW_CLICK_MS = 800;

type Axis = "x" | "y";
type Mode = "undecided" | "native" | "block" | "drive";

interface Gesture {
  mode: Mode;
  startX: number;
  startY: number;
  scroller: HTMLElement | null;
  startScrollTop: number;
  samples: Array<{ t: number; y: number }>;
}

function scrollRoom(el: HTMLElement, axis: Axis): number {
  return axis === "y" ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
}

/** Nearest element from `start` up to `stop` that the user can scroll on `axis`. */
function findScroller(start: Element | null, stop: Element, axis: Axis, win: Window): HTMLElement | null {
  for (let el = start; el; el = el.parentElement) {
    if (el instanceof HTMLElement) {
      const cs = win.getComputedStyle(el);
      const overflow = axis === "y" ? cs.overflowY : cs.overflowX;
      if (SCROLLABLE_OVERFLOW.test(overflow) && scrollRoom(el, axis) > 1) return el;
    }
    if (el === stop) break;
  }
  return null;
}

/** Can `el` scroll the way a finger moving by `delta` asks it to? */
function canScrollToward(el: HTMLElement, axis: Axis, delta: number): boolean {
  const pos = axis === "y" ? el.scrollTop : el.scrollLeft;
  return delta > 0 ? pos > 0 : pos < scrollRoom(el, axis) - 1;
}

function touchPoint(e: TouchEvent): { x: number; y: number } | null {
  if (!e.touches || e.touches.length !== 1) return null;
  return { x: e.touches[0].clientX, y: e.touches[0].clientY };
}

/** Installs the guard on `doc`. Returns a function that removes it. */
export function installModalTouchGuard(doc: Document = document): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  const now = () => win.performance.now();

  let gesture: Gesture | null = null;
  let fling: { el: HTMLElement; pos: number; v: number; last: number; raf: number } | null = null;
  let swallowClickUntil = 0;

  const stopFling = () => {
    if (!fling) return 0;
    win.cancelAnimationFrame(fling.raf);
    const v = fling.v;
    fling = null;
    return v;
  };

  const flingStep = (t: number) => {
    if (!fling) return;
    // A frame's timestamp can predate the release; such a frame moves nothing.
    const dt = Math.max(0, t - fling.last);
    fling.last = Math.max(fling.last, t);
    const max = scrollRoom(fling.el, "y");
    // Track the position in floats: scrollTop rounds away slow frames.
    fling.pos = Math.max(0, Math.min(max, fling.pos + fling.v * dt));
    fling.el.scrollTop = fling.pos;
    fling.v *= Math.pow(DECELERATION_PER_MS, dt);
    const atEdge = fling.v < 0 ? fling.pos <= 0 : fling.pos >= max;
    if (Math.abs(fling.v) < FLING_STOP_PX_PER_MS || atEdge) {
      fling = null;
      return;
    }
    fling.raf = win.requestAnimationFrame(flingStep);
  };

  const onTouchStart = (e: TouchEvent) => {
    // A tap that stops a fling only stops it, as in native lists.
    swallowClickUntil = Math.abs(stopFling()) > FLING_STOP_PX_PER_MS * 2 ? now() + SWALLOW_CLICK_MS : 0;
    const p = touchPoint(e);
    gesture = p
      ? { mode: "undecided", startX: p.x, startY: p.y, scroller: null, startScrollTop: 0, samples: [{ t: now(), y: p.y }] }
      : null;
  };

  const decide = (g: Gesture, target: EventTarget | null, dx: number, dy: number): Mode => {
    const el = target instanceof Element ? target : null;
    const modal = el?.closest(MODAL_SELECTOR) ?? null;
    if (!modal) return "block";
    const axis: Axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    const scroller = findScroller(el, modal, axis, win);
    if (axis === "x") return scroller && canScrollToward(scroller, "x", dx) ? "native" : "block";
    if (isTextEntryElement(doc.activeElement)) {
      if (!scroller) return "block";
      g.scroller = scroller;
      g.startScrollTop = scroller.scrollTop;
      return "drive";
    }
    return scroller && canScrollToward(scroller, "y", dy) ? "native" : "block";
  };

  const onTouchMove = (e: TouchEvent) => {
    const g = gesture;
    const p = touchPoint(e);
    if (!g || !p) return;
    if (!doc.querySelector(MODAL_SELECTOR)) return;
    const dx = p.x - g.startX;
    const dy = p.y - g.startY;
    if (g.mode === "undecided") {
      if (dx === 0 && dy === 0) return;
      g.mode = decide(g, e.target, dx, dy);
    }
    if (g.mode === "native") return;
    if (e.cancelable) e.preventDefault();
    if (g.mode === "drive" && g.scroller) {
      g.scroller.scrollTop = g.startScrollTop - dy;
      const t = now();
      g.samples.push({ t, y: p.y });
      while (g.samples.length > 2 && t - g.samples[0].t > VELOCITY_WINDOW_MS) g.samples.shift();
    }
  };

  const onTouchEnd = (e: TouchEvent) => {
    const g = gesture;
    gesture = null;
    if (!g || g.mode !== "drive" || !g.scroller || e.type !== "touchend") return;
    const first = g.samples[0];
    const last = g.samples[g.samples.length - 1];
    const dt = last.t - first.t;
    if (dt <= 0 || now() - last.t > VELOCITY_WINDOW_MS) return;
    const v = -(last.y - first.y) / dt;
    if (Math.abs(v) < FLING_MIN_PX_PER_MS) return;
    fling = { el: g.scroller, pos: g.scroller.scrollTop, v, last: now(), raf: 0 };
    fling.raf = win.requestAnimationFrame(flingStep);
  };

  const onClick = (e: MouseEvent) => {
    if (now() > swallowClickUntil) return;
    swallowClickUntil = 0;
    e.preventDefault();
    e.stopPropagation();
  };

  doc.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
  doc.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
  doc.addEventListener("touchend", onTouchEnd, { capture: true, passive: true });
  doc.addEventListener("touchcancel", onTouchEnd, { capture: true, passive: true });
  doc.addEventListener("click", onClick, true);

  return () => {
    stopFling();
    doc.removeEventListener("touchstart", onTouchStart, { capture: true });
    doc.removeEventListener("touchmove", onTouchMove, { capture: true });
    doc.removeEventListener("touchend", onTouchEnd, { capture: true });
    doc.removeEventListener("touchcancel", onTouchEnd, { capture: true });
    doc.removeEventListener("click", onClick, true);
  };
}
