"use client";

import { useEffect } from "react";
import {
  createSafeAreaProbe,
  isMeasurableViewport,
  isStatusColumnHidden,
  readSafeAreaInsets,
  setSideRailActive,
  shouldUseSideRail,
} from "@/lib/layout/side-rail";
import {
  isCollapsedViewport,
  readKeyboardResizeMode,
  setKeyboardResizeMode,
  type KeyboardResizeMode,
} from "@/lib/layout/keyboard-resize-mode";
import { isTextEntryElement } from "@/lib/layout/text-entry";

const KEYBOARD_OPEN_THRESHOLD_PX = 120;
// Rounding between window.innerHeight and visualViewport.height.
const VISIBLE_AREA_TOLERANCE_PX = 2;
const MOBILE_BREAKPOINT_PX = 1024;
// Fold, unfold and rotation can end without a final resize event; look again
// once the new posture has settled.
const POSTURE_SETTLE_DELAYS_MS = [120, 360, 800];
// A fold or unfold reports a 0px-tall viewport for a frame or two. Longer
// than this with no text field focused means iOS is stuck sizing the page
// for a keyboard that is not showing.
const STUCK_KEYBOARD_CONFIRM_MS = 100;

export { isTextEntryElement };

/**
 * Synchronizes iOS/Android virtual keyboard geometry from `window.visualViewport`
 * into CSS custom properties (`--vvh`, `--vv-offset-top`) and `html.keyboard-open`.
 * The properties are set whenever the visible area differs from the layout
 * viewport (keyboard, panned, or left shorter by the OS) and removed otherwise,
 * so popups and the side rail can stay on what is actually on screen.
 *
 * Also measures the live `env(safe-area-inset-*)` values and toggles
 * `html.side-rail` when the OS reserves a right-hand status column (see
 * `@/lib/layout/side-rail`), plus `html.side-rail-edge` when that column is
 * reported but hidden from the page. The rail decision is held while the
 * keyboard is open, and through the nonsense sizes reported mid fold/unfold,
 * so neither reflows the shell chrome.
 *
 * The keyboard only counts as open while a text field has focus. Without one,
 * a shorter viewport is a new posture (fold, unfold, rotation), not a
 * keyboard; treating it as a keyboard would hide the chrome until the next
 * resize.
 *
 * A foldable iPhone can get stuck sizing the page for a keyboard that is not
 * showing, which leaves the visible area 0px tall and every tap missing (see
 * `@/lib/layout/keyboard-resize-mode`). Once that is seen, the keyboard only
 * resizes the page while a text field has focus.
 *
 * Diffs all DOM writes so unchanged frames are zero-cost no-ops, coalesces focus
 * settle timers, and avoids waking on normal document `window.scroll` events.
 */
export function VisualViewportSync() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    const vv = window.visualViewport;

    let rafId: number | null = null;
    let rafPending = false;
    let focusTimers: number[] = [];
    let settleTimers: number[] = [];
    let lastWidth = window.innerWidth;
    let maxViewportHeight = Math.max(
      window.innerHeight || 0,
      root.clientHeight || 0,
      vv ? Math.round(vv.height) : 0
    );

    let lastVvh: string | null = null;
    let lastOffsetTop: string | null = null;
    let lastKeyboardOpen = false;
    let lastSideRail = false;
    let lastSideRailEdge = false;

    // The page's own keyboard setting, restored for text entry and on unmount.
    const ownResizeMode = readKeyboardResizeMode(document);
    let keyboardStuck = false;
    let collapsedSince: number | null = null;
    let inUnmeasurableState = false;

    const applyResizeMode = (textEntryFocused: boolean) => {
      if (!keyboardStuck) return;
      const mode: KeyboardResizeMode =
        textEntryFocused && ownResizeMode === "resizes-content"
          ? "resizes-content"
          : "overlays-content";
      setKeyboardResizeMode(document, mode);
    };

    const safeAreaProbe = createSafeAreaProbe(document);
    (document.body ?? root).appendChild(safeAreaProbe);

    const applySideRail = (next: boolean, edge: boolean) => {
      const nextEdge = next && edge;
      if (nextEdge !== lastSideRailEdge) {
        root.classList.toggle("side-rail-edge", nextEdge);
        lastSideRailEdge = nextEdge;
      }
      if (next === lastSideRail) return;
      root.classList.toggle("side-rail", next);
      lastSideRail = next;
      setSideRailActive(next);
    };

    const syncSideRail = (
      layoutWidth: number,
      layoutHeight: number,
      visibleRight: number,
      scale = 1
    ) => {
      // Hold the current layout while the keyboard is up: browsers that shrink
      // the layout viewport for the keyboard would otherwise flip the chrome.
      if (lastKeyboardOpen) return;
      // iOS allows pinch-zoom despite user-scalable=no; a zoomed visual
      // viewport is not a hidden column.
      if (scale > 1.01) return;
      // Fold/unfold transitions report nonsense sizes for a frame; keep the
      // current layout until a real size arrives.
      const viewport = { width: layoutWidth, height: layoutHeight };
      if (!isMeasurableViewport(viewport)) return;
      const insets = readSafeAreaInsets(safeAreaProbe);
      applySideRail(
        shouldUseSideRail(viewport, insets),
        isStatusColumnHidden(layoutWidth, visibleRight, insets)
      );
    };

    const clearSettleTimers = () => {
      for (const t of settleTimers) {
        window.clearTimeout(t);
      }
      settleTimers = [];
    };

    const scheduleSettle = () => {
      clearSettleTimers();
      settleTimers = POSTURE_SETTLE_DELAYS_MS.map((ms) =>
        window.setTimeout(scheduleSync, ms)
      );
    };

    const clearFocusTimers = () => {
      if (focusTimers.length === 0) return;
      for (const t of focusTimers) {
        window.clearTimeout(t);
      }
      focusTimers = [];
    };

    const applyState = (
      nextVvh: string | null,
      nextOffsetTop: string | null,
      nextKeyboardOpen: boolean
    ) => {
      if (nextVvh !== lastVvh) {
        if (nextVvh === null) {
          root.style.removeProperty("--vvh");
        } else {
          root.style.setProperty("--vvh", nextVvh);
        }
        lastVvh = nextVvh;
      }

      if (nextOffsetTop !== lastOffsetTop) {
        if (nextOffsetTop === null) {
          root.style.removeProperty("--vv-offset-top");
        } else {
          root.style.setProperty("--vv-offset-top", nextOffsetTop);
        }
        lastOffsetTop = nextOffsetTop;
      }

      if (nextKeyboardOpen !== lastKeyboardOpen) {
        root.classList.toggle("keyboard-open", nextKeyboardOpen);
        lastKeyboardOpen = nextKeyboardOpen;
      }
    };

    const syncNow = () => {
      rafPending = false;
      rafId = null;

      const currentWidth = window.innerWidth;
      const layoutWidth = root.clientWidth || currentWidth;
      if (!vv || currentWidth >= MOBILE_BREAKPOINT_PX) {
        inUnmeasurableState = false;
        collapsedSince = null;
        lastWidth = currentWidth;
        applyState(null, null, false);
        syncSideRail(layoutWidth, window.innerHeight || root.clientHeight, currentWidth);
        return;
      }

      const layoutHeight = window.innerHeight || root.clientHeight;
      const visualHeight = Math.round(vv.height);
      const offsetTop = Math.max(0, Math.round(vv.offsetTop));

      // Fold/unfold transitions report 0 or negative sizes for a frame. Change
      // nothing until a real size arrives, and look again once it settles.
      const textEntryFocused = isTextEntryElement(document.activeElement);
      if (
        !isMeasurableViewport({ width: currentWidth, height: layoutHeight }) ||
        !(visualHeight > 0)
      ) {
        const wasCollapsed = collapsedSince !== null;
        const collapsed =
          !textEntryFocused &&
          document.visibilityState === "visible" &&
          isCollapsedViewport({
            width: currentWidth,
            innerHeight: window.innerHeight,
            visualHeight: vv.height,
          });
        if (!collapsed) {
          collapsedSince = null;
        } else if (collapsedSince === null) {
          collapsedSince = performance.now();
        } else if (performance.now() - collapsedSince >= STUCK_KEYBOARD_CONFIRM_MS) {
          keyboardStuck = true;
        }
        applyResizeMode(textEntryFocused);
        // Schedule one bounded settle pass when entering the unmeasurable/collapsed
        // state rather than re-arming 120ms timers on every settle tick.
        if (!inUnmeasurableState || (!wasCollapsed && collapsedSince !== null)) {
          inUnmeasurableState = true;
          scheduleSettle();
        }
        return;
      }
      inUnmeasurableState = false;
      collapsedSince = null;
      // Re-assert the mode: the framework may rewrite the viewport meta.
      applyResizeMode(textEntryFocused);

      const widthChanged = Math.abs(currentWidth - lastWidth) > 40;
      if (widthChanged) {
        lastWidth = currentWidth;
        scheduleSettle();
      }
      // With no text field focused there is no keyboard, so the current size
      // is the full viewport. Re-baseline on width changes unless the keyboard
      // is already open under resizes-content, where unfolding would otherwise
      // collapse the baseline to the keyboard-shrunk height and flip the rail.
      if (!textEntryFocused || (widthChanged && !lastKeyboardOpen)) {
        maxViewportHeight = Math.max(layoutHeight, visualHeight);
      } else {
        maxViewportHeight = Math.max(maxViewportHeight, layoutHeight, visualHeight);
      }

      const heightDelta = Math.max(
        layoutHeight - visualHeight,
        maxViewportHeight - visualHeight
      );
      const isKeyboardOpen = textEntryFocused && heightDelta > KEYBOARD_OPEN_THRESHOLD_PX;
      // iOS can leave the visible area shorter than the layout viewport with
      // no keyboard (seen after fold/unfold and app switches). Fixed chrome
      // then drifts as the page scrolls, so publish the visible area for it
      // to follow. A pinch-zoomed viewport is the user's choice; leave it.
      const visibleAreaShorter =
        (vv.scale ?? 1) <= 1.01 && layoutHeight - visualHeight > VISIBLE_AREA_TOLERANCE_PX;

      if (isKeyboardOpen || offsetTop > 0 || visibleAreaShorter) {
        applyState(`${visualHeight}px`, `${offsetTop}px`, isKeyboardOpen);
      } else {
        applyState(null, null, false);
      }
      syncSideRail(layoutWidth, layoutHeight, vv.offsetLeft + vv.width, vv.scale);
    };

    const scheduleSync = () => {
      if (rafPending) return;
      rafPending = true;
      rafId = window.requestAnimationFrame(syncNow);
    };

    const handleFocusIn = (event: FocusEvent) => {
      // Before the keyboard arrives, so the page is sized around it.
      applyResizeMode(isTextEntryElement(event.target as Element | null));
      if (window.innerWidth >= MOBILE_BREAKPOINT_PX) return;
      clearFocusTimers();
      scheduleSync();
      // iOS Safari / standalone PWA animates the keyboard over ~300ms
      focusTimers = [
        window.setTimeout(syncNow, 60),
        window.setTimeout(syncNow, 180),
        window.setTimeout(syncNow, 360),
      ];
    };

    const handleFocusOut = (event: FocusEvent) => {
      // Before the keyboard leaves, so its departure cannot collapse the page.
      applyResizeMode(isTextEntryElement(event.relatedTarget as Element | null));
      if (window.innerWidth >= MOBILE_BREAKPOINT_PX && !lastKeyboardOpen) return;
      clearFocusTimers();
      scheduleSync();
      // iOS Safari settles visualViewport slightly after blur animation completes
      focusTimers = [
        window.setTimeout(syncNow, 120),
        window.setTimeout(syncNow, 320),
      ];
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") scheduleSettle();
    };

    syncNow();

    vv?.addEventListener("resize", scheduleSync);
    vv?.addEventListener("scroll", scheduleSync);
    window.addEventListener("resize", scheduleSync, { passive: true });
    window.addEventListener("orientationchange", scheduleSettle, { passive: true });
    window.addEventListener("pageshow", scheduleSettle, { passive: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focusin", handleFocusIn, { passive: true });
    window.addEventListener("focusout", handleFocusOut, { passive: true });

    // The probe's box is its env() padding, so this fires whenever the OS
    // changes the safe-area insets, with or without a resize event.
    const insetObserver =
      typeof ResizeObserver === "function" ? new ResizeObserver(scheduleSync) : null;
    insetObserver?.observe(safeAreaProbe, { box: "border-box" });

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      clearFocusTimers();
      clearSettleTimers();
      insetObserver?.disconnect();
      vv?.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("orientationchange", scheduleSettle);
      window.removeEventListener("pageshow", scheduleSettle);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("focusout", handleFocusOut);
      applyState(null, null, false);
      applySideRail(false, false);
      if (keyboardStuck && ownResizeMode === "resizes-content") {
        setKeyboardResizeMode(document, "resizes-content");
      }
      safeAreaProbe.remove();
    };
  }, []);

  return null;
}
