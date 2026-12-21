/**
 * Compact side-rail layout for viewports where the OS keeps a vertical status
 * column along the right edge (e.g. iPhone Duo's folded cover screen and its
 * unfolded landscape posture, as a Home Screen web app).
 *
 * The column has two parts: the top holds the camera, clock and status icons
 * (and grows with Live Activities), and must never hold page content. The rest
 * of the column is free for app controls, which is where the rail lives —
 * centred in the column and anchored to its foot, like a native vertical tab
 * bar. Main content always stays left of the column.
 *
 * The decision is driven only by what the browser reports — the CSS
 * `env(safe-area-inset-*)` values and the layout viewport size — never by a
 * device model or a hard-coded column width. WebKit does not expose the height
 * of the status section, so CSS keeps a fixed top allowance for it
 * (`--side-rail-status-clearance`) and the rail scrolls rather than grow into it.
 */

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export const ZERO_INSETS: SafeAreaInsets = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

/** Matches the `lg` breakpoint where the desktop sidebar takes over. */
export const SIDE_RAIL_MAX_WIDTH_PX = 1024;

/**
 * Width of the rail itself (`--side-rail-width: 3.25rem` in globals.css). A
 * reported right column must be at least this wide — and this much wider than
 * the left inset — to hold the rail. Phones in landscape report symmetric
 * left/right insets for the sensor housing and portrait phones report none, so
 * only a one-sided column qualifies. This is a property of the rail, not of any
 * device; the column's actual width always comes from `env()`.
 */
export const SIDE_RAIL_WIDTH_PX = 52;

/** Matches `--side-rail-gap: 0.5rem` in globals.css. */
export const SIDE_RAIL_GAP_PX = 8;

/**
 * Wider viewports are ordinary phones in landscape (roughly 2:1 or wider),
 * where some Android browsers report a one-sided display-cutout inset. Those
 * keep the bottom bars.
 */
export const SIDE_RAIL_MAX_ASPECT_RATIO = 1.75;

export function shouldUseSideRail(viewport: ViewportSize, insets: SafeAreaInsets): boolean {
  const { width, height } = viewport;
  if (!(width > 0) || !(height > 0)) return false;
  if (width >= SIDE_RAIL_MAX_WIDTH_PX) return false;

  const right = Math.max(0, insets.right || 0);
  const left = Math.max(0, insets.left || 0);
  if (right < SIDE_RAIL_WIDTH_PX || right - left < SIDE_RAIL_WIDTH_PX) return false;

  return width / height <= SIDE_RAIL_MAX_ASPECT_RATIO;
}

/**
 * Fold and unfold transitions on iPhone Duo briefly report nonsense sizes
 * (heights of 0 or -33554432 were seen on a device). Such frames say nothing
 * about the layout, so callers keep their current decision.
 */
export function isMeasurableViewport(viewport: ViewportSize): boolean {
  return Number.isFinite(viewport.width) && Number.isFinite(viewport.height) && viewport.width > 0 && viewport.height > 0;
}

/**
 * True when the right column is reported as an inset but the page cannot see
 * it: the visual viewport ends at (or before) the column's left edge. Seen on
 * a device as a 382px-wide visual viewport inside a 466px layout viewport,
 * the difference being exactly the reported right inset. The column then
 * can't show the rail or take taps, so the rail goes just inside the usable
 * edge instead.
 *
 * `visibleRight` is `visualViewport.offsetLeft + visualViewport.width`.
 */
export function isStatusColumnHidden(layoutWidth: number, visibleRight: number, insets: SafeAreaInsets): boolean {
  const right = Math.max(0, insets.right || 0);
  if (!(layoutWidth > 0) || !(visibleRight > 0) || right === 0) return false;
  return visibleRight <= layoutWidth - right + 1;
}

function parsePx(value: string | null | undefined): number {
  const parsed = Number.parseFloat(value ?? "");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Creates an invisible element whose padding resolves to the live
 * `env(safe-area-inset-*)` values so they can be read from script.
 */
export function createSafeAreaProbe(doc: Document = document): HTMLElement {
  const probe = doc.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.dataset.safeAreaProbe = "";
  const style = probe.style;
  style.position = "fixed";
  style.top = "0";
  style.left = "0";
  style.width = "0";
  style.height = "0";
  style.visibility = "hidden";
  style.pointerEvents = "none";
  style.setProperty("padding-top", "env(safe-area-inset-top, 0px)");
  style.setProperty("padding-right", "env(safe-area-inset-right, 0px)");
  style.setProperty("padding-bottom", "env(safe-area-inset-bottom, 0px)");
  style.setProperty("padding-left", "env(safe-area-inset-left, 0px)");
  return probe;
}

export function readSafeAreaInsets(probe: Element | null | undefined): SafeAreaInsets {
  if (!probe || typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return ZERO_INSETS;
  }
  const computed = window.getComputedStyle(probe);
  return {
    top: parsePx(computed.paddingTop),
    right: parsePx(computed.paddingRight),
    bottom: parsePx(computed.paddingBottom),
    left: parsePx(computed.paddingLeft),
  };
}

/* ---------- Shared layout state (written by VisualViewportSync) ---------- */

let sideRailActive = false;
const listeners = new Set<() => void>();

export function getSideRailActive(): boolean {
  return sideRailActive;
}

export function getSideRailServerSnapshot(): boolean {
  return false;
}

export function setSideRailActive(next: boolean): void {
  if (next === sideRailActive) return;
  sideRailActive = next;
  for (const listener of listeners) listener();
}

export function subscribeSideRail(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Horizontal range, in CSS px, that floating popovers should stay inside.
 * While the side rail is active that is the area beside the status column
 * (plus the rail width and gap when `side-rail-edge` docks the rail inside the
 * usable edge); otherwise it is the whole window, as before.
 */
export function getUsableViewportRange(doc: Document = document): { left: number; right: number } {
  const win = doc.defaultView;
  const windowWidth = win?.innerWidth ?? 0;
  if (!getSideRailActive()) return { left: 0, right: windowWidth };
  const layoutWidth = doc.documentElement.clientWidth || windowWidth;
  const insets = readSafeAreaInsets(doc.querySelector("[data-safe-area-probe]"));
  const edgeClearance = doc.documentElement.classList.contains("side-rail-edge")
    ? SIDE_RAIL_WIDTH_PX + SIDE_RAIL_GAP_PX
    : 0;
  return {
    left: insets.left,
    right: Math.max(insets.left, layoutWidth - insets.right - edgeClearance),
  };
}
