import { afterEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import {
  SIDE_RAIL_GAP_PX,
  SIDE_RAIL_MAX_ASPECT_RATIO,
  SIDE_RAIL_MAX_WIDTH_PX,
  SIDE_RAIL_WIDTH_PX,
  ZERO_INSETS,
  createSafeAreaProbe,
  getSideRailActive,
  getUsableViewportRange,
  isMeasurableViewport,
  isStatusColumnHidden,
  readSafeAreaInsets,
  setSideRailActive,
  shouldUseSideRail,
  subscribeSideRail,
  type SafeAreaInsets,
} from '../side-rail';

const insets = (partial: Partial<SafeAreaInsets>): SafeAreaInsets => ({ ...ZERO_INSETS, ...partial });

/*
 * Viewport and inset figures below are illustrative (published iPhone Duo point
 * sizes and typical iPhone values), not on-device measurements. The decision
 * must hold for any status-column width, which the property tests cover.
 */
describe('shouldUseSideRail', () => {
  it('uses the rail on a folded cover screen that reports a right status column', () => {
    expect(shouldUseSideRail({ width: 466, height: 678 }, insets({ right: 84 }))).toBe(true);
  });

  it('uses the rail on an unfolded landscape screen that reports a right status column', () => {
    expect(shouldUseSideRail({ width: 951, height: 669 }, insets({ right: 84, bottom: 20 }))).toBe(true);
  });

  it('keeps bottom bars on unfolded portrait, where the status bar is on top', () => {
    expect(shouldUseSideRail({ width: 669, height: 951 }, insets({ top: 54, bottom: 20 }))).toBe(false);
  });

  it('keeps bottom bars on ordinary phones in portrait and landscape', () => {
    expect(shouldUseSideRail({ width: 402, height: 874 }, insets({ top: 62, bottom: 34 }))).toBe(false);
    expect(shouldUseSideRail({ width: 375, height: 553 }, ZERO_INSETS)).toBe(false);
    // Landscape phones report symmetric side insets for the sensor housing.
    expect(shouldUseSideRail({ width: 874, height: 402 }, insets({ left: 62, right: 62, bottom: 21 }))).toBe(false);
    // Some Android browsers report a one-sided cutout inset in landscape.
    expect(shouldUseSideRail({ width: 915, height: 412 }, insets({ right: 32 }))).toBe(false);
  });

  it('never replaces the desktop sidebar', () => {
    expect(shouldUseSideRail({ width: SIDE_RAIL_MAX_WIDTH_PX, height: 768 }, insets({ right: 84 }))).toBe(false);
    expect(shouldUseSideRail({ width: 1440, height: 900 }, insets({ right: 84 }))).toBe(false);
  });

  it('keeps bottom bars when the browser reports no column (strip outside the viewport)', () => {
    expect(shouldUseSideRail({ width: 382, height: 678 }, ZERO_INSETS)).toBe(false);
  });

  it('ignores a left-only column and a column too narrow to hold the rail', () => {
    expect(shouldUseSideRail({ width: 466, height: 678 }, insets({ left: 84 }))).toBe(false);
    expect(shouldUseSideRail({ width: 466, height: 678 }, insets({ right: SIDE_RAIL_WIDTH_PX - 1 }))).toBe(false);
    expect(shouldUseSideRail({ width: 466, height: 678 }, insets({ right: 44 }))).toBe(false);
    expect(shouldUseSideRail({ width: 466, height: 678 }, insets({ right: SIDE_RAIL_WIDTH_PX }))).toBe(true);
  });

  it('rejects empty or invalid viewports', () => {
    expect(shouldUseSideRail({ width: 0, height: 678 }, insets({ right: 84 }))).toBe(false);
    expect(shouldUseSideRail({ width: 466, height: 0 }, insets({ right: 84 }))).toBe(false);
    expect(shouldUseSideRail({ width: Number.NaN, height: 678 }, insets({ right: 84 }))).toBe(false);
  });

  it('does not depend on a specific status-column width', () => {
    fc.assert(
      fc.property(fc.integer({ min: SIDE_RAIL_WIDTH_PX, max: 160 }), (strip) => {
        expect(shouldUseSideRail({ width: 466, height: 678 }, insets({ right: strip }))).toBe(true);
        expect(shouldUseSideRail({ width: 951, height: 669 }, insets({ right: strip }))).toBe(true);
      })
    );
  });

  it('never activates for symmetric side insets', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 200, max: 1023 }),
        fc.integer({ min: 200, max: 1400 }),
        fc.integer({ min: 0, max: 120 }),
        (width, height, side) => {
          expect(shouldUseSideRail({ width, height }, insets({ left: side, right: side }))).toBe(false);
        }
      )
    );
  });

  it('never activates on wide landscape viewports', () => {
    fc.assert(
      fc.property(fc.integer({ min: 300, max: 1023 }), fc.integer({ min: 20, max: 160 }), (width, strip) => {
        const height = Math.floor(width / (SIDE_RAIL_MAX_ASPECT_RATIO + 0.01));
        expect(shouldUseSideRail({ width, height }, insets({ right: strip }))).toBe(false);
      })
    );
  });
});

/*
 * Values below come from a probe page running as a Home Screen app on an
 * iPhone Duo (Safari 27.3).
 */
describe('device readings', () => {
  const column = insets({ right: 84, bottom: 34 });

  it('uses the rail on the folded cover and unfolded landscape as measured', () => {
    expect(shouldUseSideRail({ width: 466, height: 678 }, column)).toBe(true);
    expect(shouldUseSideRail({ width: 951, height: 669 }, column)).toBe(true);
  });

  it('treats the transient sizes reported mid fold/unfold as unmeasurable', () => {
    expect(isMeasurableViewport({ width: 466, height: 678 })).toBe(true);
    expect(isMeasurableViewport({ width: 951, height: 0 })).toBe(false);
    expect(isMeasurableViewport({ width: 466, height: -33554432 })).toBe(false);
    expect(isMeasurableViewport({ width: Number.NaN, height: 678 })).toBe(false);
  });

  it('detects a column that is reported but hidden from the page', () => {
    // 382px visual viewport inside a 466px layout viewport, 84px right inset.
    expect(isStatusColumnHidden(466, 382, column)).toBe(true);
    // Steady state: the page sees the whole layout viewport, column included.
    expect(isStatusColumnHidden(466, 466, column)).toBe(false);
    expect(isStatusColumnHidden(951, 951, column)).toBe(false);
  });

  it('never reports a hidden column without an inset or a layout size', () => {
    expect(isStatusColumnHidden(466, 382, ZERO_INSETS)).toBe(false);
    expect(isStatusColumnHidden(0, 382, column)).toBe(false);
    expect(isStatusColumnHidden(466, Number.NaN, column)).toBe(false);
  });
});

describe('safe-area probe', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates an invisible, non-interactive probe', () => {
    const probe = createSafeAreaProbe(document);
    expect(probe.getAttribute('aria-hidden')).toBe('true');
    expect(probe.hasAttribute('data-safe-area-probe')).toBe(true);
    expect(probe.style.visibility).toBe('hidden');
    expect(probe.style.pointerEvents).toBe('none');
    expect(probe.style.position).toBe('fixed');
  });

  it('reads computed padding as inset values and clamps invalid ones to zero', () => {
    const probe = createSafeAreaProbe(document);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      paddingTop: '0px',
      paddingRight: '83.5px',
      paddingBottom: 'auto',
      paddingLeft: '-4px',
    } as CSSStyleDeclaration);
    expect(readSafeAreaInsets(probe)).toEqual({ top: 0, right: 83.5, bottom: 0, left: 0 });
  });

  it('returns zero insets without a probe', () => {
    expect(readSafeAreaInsets(null)).toEqual(ZERO_INSETS);
  });
});

describe('usable viewport range', () => {
  afterEach(() => {
    setSideRailActive(false);
    document.documentElement.classList.remove('side-rail-edge');
    document.querySelectorAll('[data-safe-area-probe]').forEach((el) => el.remove());
    delete (document.documentElement as unknown as Record<string, unknown>).clientWidth;
    vi.restoreAllMocks();
  });

  const reportColumn = (right: number) => {
    document.body.appendChild(createSafeAreaProbe(document));
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) =>
      el instanceof HTMLElement && el.hasAttribute('data-safe-area-probe')
        ? ({ paddingTop: '0px', paddingRight: `${right}px`, paddingBottom: '34px', paddingLeft: '0px' } as CSSStyleDeclaration)
        : real(el, pseudo)
    );
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 466 });
  };

  it('is the whole window when the rail is off, as before', () => {
    reportColumn(84);
    expect(getUsableViewportRange()).toEqual({ left: 0, right: window.innerWidth });
  });

  it('stops at the status column while the rail is active', () => {
    reportColumn(84);
    setSideRailActive(true);
    expect(getUsableViewportRange()).toEqual({ left: 0, right: 382 });
  });

  it('also clears the edge-docked rail when side-rail-edge is active', () => {
    reportColumn(84);
    setSideRailActive(true);
    document.documentElement.classList.add('side-rail-edge');
    expect(getUsableViewportRange()).toEqual({
      left: 0,
      right: 466 - 84 - SIDE_RAIL_WIDTH_PX - SIDE_RAIL_GAP_PX,
    });
  });
});

describe('side-rail store', () => {
  afterEach(() => {
    setSideRailActive(false);
  });

  it('notifies subscribers only when the value changes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSideRail(listener);

    setSideRailActive(true);
    setSideRailActive(true);
    expect(getSideRailActive()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    setSideRailActive(false);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    setSideRailActive(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
