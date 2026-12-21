import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { VisualViewportSync } from '../visual-viewport-sync';
import { getSideRailActive, setSideRailActive, type SafeAreaInsets } from '@/lib/layout/side-rail';

type Listener = (event: Event) => void;

function createMockVisualViewport(height: number, width = Number.NaN) {
  const listeners = new Map<string, Set<Listener>>();
  return {
    height,
    width,
    offsetTop: 0,
    offsetLeft: 0,
    scale: 1,
    addEventListener: (type: string, fn: Listener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: Listener) => {
      listeners.get(type)?.delete(fn);
    },
    fire(type: string) {
      listeners.get(type)?.forEach((fn) => fn(new Event(type)));
    },
  };
}

describe('VisualViewportSync side rail', () => {
  const originalInnerHeight = window.innerHeight;
  const originalInnerWidth = window.innerWidth;
  const originalVisualViewport = window.visualViewport;
  const realGetComputedStyle = window.getComputedStyle.bind(window);
  let reportedInsets: SafeAreaInsets;

  const setViewport = (width: number, height: number) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  };
  // jsdom has no layout; stand in for the layout viewport width.
  const setLayoutWidth = (width: number) => {
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: width });
  };
  // jsdom has no layout; stand in for the layout viewport height that iOS
  // falls back to when innerHeight reads 0 mid-transition.
  const setLayoutHeight = (height: number) => {
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: height });
  };
  const html = () => document.documentElement.classList;
  const focusTextField = () => {
    const input = document.createElement('input');
    input.setAttribute('data-test-text-field', '');
    document.body.appendChild(input);
    input.focus();
    return input;
  };

  beforeEach(() => {
    reportedInsets = { top: 0, right: 0, bottom: 0, left: 0 };
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    // jsdom cannot resolve env(); report the insets the OS would expose.
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
      if (el instanceof HTMLElement && el.hasAttribute('data-safe-area-probe')) {
        return {
          paddingTop: `${reportedInsets.top}px`,
          paddingRight: `${reportedInsets.right}px`,
          paddingBottom: `${reportedInsets.bottom}px`,
          paddingLeft: `${reportedInsets.left}px`,
        } as CSSStyleDeclaration;
      }
      return realGetComputedStyle(el, pseudo);
    });
  });

  afterEach(() => {
    setViewport(originalInnerWidth, originalInnerHeight);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: originalVisualViewport });
    document.documentElement.classList.remove('keyboard-open', 'side-rail', 'side-rail-edge');
    delete (document.documentElement as unknown as Record<string, unknown>).clientWidth;
    delete (document.documentElement as unknown as Record<string, unknown>).clientHeight;
    document.querySelectorAll('[data-test-text-field]').forEach((el) => el.remove());
    document.head.querySelectorAll('meta[name="viewport"]').forEach((el) => el.remove());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty('--vvh');
    document.documentElement.style.removeProperty('--vv-offset-top');
    setSideRailActive(false);
    vi.restoreAllMocks();
  });

  it('enables the rail when the OS reports a right status column and follows fold/unfold changes', () => {
    const vv = createMockVisualViewport(678);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    reportedInsets = { top: 0, right: 84, bottom: 20, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(document.documentElement.classList.contains('side-rail')).toBe(true);
    expect(getSideRailActive()).toBe(true);

    // Unfold to portrait: status bar moves to the top, no side column.
    act(() => {
      setViewport(669, 951);
      vv.height = 951;
      reportedInsets = { top: 54, right: 0, bottom: 20, left: 0 };
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.documentElement.classList.contains('side-rail')).toBe(false);
    expect(getSideRailActive()).toBe(false);

    // Rotate the unfolded screen to landscape: the column returns on the right.
    act(() => {
      setViewport(951, 669);
      vv.height = 669;
      reportedInsets = { top: 0, right: 84, bottom: 20, left: 0 };
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.documentElement.classList.contains('side-rail')).toBe(true);

    unmount();
  });

  it('keeps ordinary phones and desktop on the default layout', () => {
    const vv = createMockVisualViewport(874);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(402, 874);
    reportedInsets = { top: 62, right: 0, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(document.documentElement.classList.contains('side-rail')).toBe(false);

    act(() => {
      setViewport(874, 402);
      vv.height = 402;
      reportedInsets = { top: 0, right: 62, bottom: 21, left: 62 };
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.documentElement.classList.contains('side-rail')).toBe(false);

    act(() => {
      setViewport(1280, 800);
      vv.height = 800;
      reportedInsets = { top: 0, right: 84, bottom: 0, left: 0 };
      window.dispatchEvent(new Event('resize'));
    });
    expect(document.documentElement.classList.contains('side-rail')).toBe(false);

    unmount();
  });

  it('holds the rail while the keyboard is open, even if the layout viewport shrinks', () => {
    const vv = createMockVisualViewport(669);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(951, 669);
    reportedInsets = { top: 0, right: 84, bottom: 20, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(document.documentElement.classList.contains('side-rail')).toBe(true);

    // Keyboard opens; a browser that resizes content shrinks innerHeight too,
    // which on its own would read as a wide landscape phone.
    act(() => {
      focusTextField();
      setViewport(951, 330);
      vv.height = 330;
      vv.fire('resize');
    });
    expect(document.documentElement.classList.contains('keyboard-open')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--vvh')).toBe('330px');
    expect(document.documentElement.classList.contains('side-rail')).toBe(true);

    // Keyboard closes: the rail decision is re-evaluated and stays on.
    act(() => {
      setViewport(951, 669);
      vv.height = 669;
      vv.fire('resize');
    });
    expect(document.documentElement.classList.contains('keyboard-open')).toBe(false);
    expect(document.documentElement.classList.contains('side-rail')).toBe(true);

    unmount();
  });

  it('keeps the rail through the nonsense sizes reported mid fold/unfold', () => {
    const vv = createMockVisualViewport(678, 466);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    setLayoutWidth(466);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail')).toBe(true);

    // Sizes seen on a device while unfolding: zero and -2^25 heights.
    for (const [w, h] of [[951, 0], [466, -33554432], [466, 0]] as const) {
      act(() => {
        setViewport(w, h);
        vv.width = w;
        vv.height = Math.max(0, h);
        window.dispatchEvent(new Event('resize'));
      });
      expect(html().contains('side-rail')).toBe(true);
      expect(getSideRailActive()).toBe(true);
    }

    // The unfolded landscape size settles; still a rail posture.
    act(() => {
      setViewport(951, 669);
      setLayoutWidth(951);
      vv.width = 951;
      vv.height = 669;
      window.dispatchEvent(new Event('resize'));
    });
    expect(html().contains('side-rail')).toBe(true);
    expect(html().contains('keyboard-open')).toBe(false);

    unmount();
  });

  it('does not mistake an unfold for an open keyboard when the sizes arrive out of step', () => {
    const vv = createMockVisualViewport(678, 466);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    setLayoutWidth(466);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail')).toBe(true);

    // The window passes through portrait, then reaches landscape a frame
    // before the visual viewport does: the landscape height is shorter than
    // the stale one, which used to read as a keyboard and hide the rail.
    const frames = [
      { w: 669, h: 951, vvh: 951 },
      { w: 951, h: 669, vvh: 951 },
      { w: 951, h: 669, vvh: 669 },
    ];
    for (const f of frames) {
      act(() => {
        setViewport(f.w, f.h);
        setLayoutWidth(f.w);
        vv.width = f.w;
        vv.height = f.vvh;
        vv.fire('resize');
      });
    }
    expect(html().contains('keyboard-open')).toBe(false);
    expect(html().contains('side-rail')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--vvh')).toBe('');

    unmount();
  });

  it('ignores a zero-height frame instead of reading it as a keyboard', () => {
    const vv = createMockVisualViewport(678, 466);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    setLayoutWidth(466);
    setLayoutHeight(678);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);

    // innerHeight reads 0, so the sync falls back to a stale clientHeight
    // while the visual viewport is also 0.
    act(() => {
      setViewport(951, 0);
      vv.width = 951;
      vv.height = 0;
      vv.fire('resize');
    });
    expect(html().contains('keyboard-open')).toBe(false);
    expect(html().contains('side-rail')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--vvh')).toBe('');

    unmount();
  });

  describe('stuck keyboard (0px visible area after a fold, unfold or unlock)', () => {
    const OWN = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content';
    const STUCK = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=overlays-content';
    let meta: HTMLMetaElement;
    let vv: ReturnType<typeof createMockVisualViewport>;

    const mountUnfolded = () => {
      meta = document.createElement('meta');
      meta.name = 'viewport';
      meta.content = OWN;
      document.head.appendChild(meta);
      vi.useFakeTimers();
      vv = createMockVisualViewport(669, 951);
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
      setViewport(951, 669);
      setLayoutWidth(951);
      setLayoutHeight(669);
      reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };
      return render(<VisualViewportSync />);
    };
    // What the Duo reports ~40ms after the first touch following an unfold.
    const collapse = () => {
      setViewport(951, 0);
      vv.height = 0;
      vv.fire('resize');
    };
    const restore = (height = 669) => {
      setViewport(951, height);
      vv.height = height;
      vv.fire('resize');
    };

    it('stops the keyboard resizing the page once the 0px state persists', () => {
      const { unmount } = mountUnfolded();
      act(() => collapse());
      expect(meta.content).toBe(OWN);
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(meta.content).toBe(STUCK);
      // The rail and chrome are held through it.
      expect(html().contains('side-rail')).toBe(true);
      expect(html().contains('keyboard-open')).toBe(false);
      unmount();
    });

    it('leaves the setting alone for the 0px frames of a normal unfold', () => {
      const { unmount } = mountUnfolded();
      act(() => collapse());
      act(() => {
        vi.advanceTimersByTime(60);
        restore();
      });
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(meta.content).toBe(OWN);
      unmount();
    });

    it('lets the keyboard resize the page again only while a text field has focus', () => {
      const { unmount } = mountUnfolded();
      act(() => collapse());
      act(() => {
        vi.advanceTimersByTime(400);
        restore();
      });
      expect(meta.content).toBe(STUCK);

      let input!: HTMLInputElement;
      act(() => {
        input = focusTextField();
      });
      expect(meta.content).toBe(OWN);

      act(() => {
        input.blur();
      });
      expect(meta.content).toBe(STUCK);
      unmount();
    });

    it('does not read a 0px frame as stuck while a text field has focus', () => {
      const { unmount } = mountUnfolded();
      act(() => {
        focusTextField();
        collapse();
        vi.advanceTimersByTime(1000);
      });
      expect(meta.content).toBe(OWN);
      unmount();
    });

    it('never touches the setting on a device that does not get stuck', () => {
      const { unmount } = mountUnfolded();
      act(() => {
        const input = focusTextField();
        restore(323);
        vi.advanceTimersByTime(400);
        input.blur();
        restore();
        vi.advanceTimersByTime(400);
      });
      expect(meta.content).toBe(OWN);
      unmount();
    });

    it('puts the page\'s own setting back on unmount', () => {
      const { unmount } = mountUnfolded();
      act(() => collapse());
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(meta.content).toBe(STUCK);
      unmount();
      expect(meta.content).toBe(OWN);
    });

    it('stops settle timers after a bounded pass when the viewport stays collapsed', () => {
      const { unmount } = mountUnfolded();
      act(() => collapse());
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(meta.content).toBe(STUCK);
      // Bounded settle pass (120/360/800ms) completes with zero dangling timers.
      expect(vi.getTimerCount()).toBe(0);
      unmount();
    });
  });

  it('keeps keyboard-open and holds the rail when unfolding mid-typing under resizes-content', () => {
    const vv = createMockVisualViewport(678, 466);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    setLayoutWidth(466);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail')).toBe(true);

    // Open keyboard on cover screen (resizes-content shrinks both heights).
    let input!: HTMLInputElement;
    act(() => {
      input = focusTextField();
      setViewport(466, 306);
      vv.height = 306;
      vv.fire('resize');
    });
    expect(html().contains('keyboard-open')).toBe(true);
    expect(html().contains('side-rail')).toBe(true);

    // Unfold to landscape while still typing: width jumps from 466 to 951,
    // height stays keyboard-shrunk (330px). Must stay keyboard-open and keep the rail.
    act(() => {
      setViewport(951, 330);
      setLayoutWidth(951);
      vv.width = 951;
      vv.height = 330;
      window.dispatchEvent(new Event('resize'));
    });
    expect(html().contains('keyboard-open')).toBe(true);
    expect(html().contains('side-rail')).toBe(true);
    expect(getSideRailActive()).toBe(true);

    // Closing the keyboard restores the full landscape viewport cleanly.
    act(() => {
      input.blur();
      setViewport(951, 669);
      vv.height = 669;
      vv.fire('resize');
    });
    expect(html().contains('keyboard-open')).toBe(false);
    expect(html().contains('side-rail')).toBe(true);

    unmount();
  });

  it('publishes the visible area when iOS leaves it shorter than the layout viewport', () => {
    const vv = createMockVisualViewport(669, 951);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(951, 669);
    setLayoutWidth(951);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--vvh')).toBe('');

    // After an unfold the layout viewport keeps a taller height than what is
    // on screen, with no keyboard. The rail must follow what is on screen.
    act(() => {
      setViewport(951, 951);
      vv.fire('resize');
    });
    expect(html().contains('keyboard-open')).toBe(false);
    expect(html().contains('side-rail')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--vvh')).toBe('669px');
    expect(document.documentElement.style.getPropertyValue('--vv-offset-top')).toBe('0px');

    // Scrolling now pans the visible area down the layout viewport.
    act(() => {
      vv.offsetTop = 140;
      vv.fire('scroll');
    });
    expect(document.documentElement.style.getPropertyValue('--vv-offset-top')).toBe('140px');

    // Once the OS lines the two up again, the rail goes back to the full viewport.
    act(() => {
      setViewport(951, 669);
      vv.offsetTop = 0;
      vv.fire('resize');
    });
    expect(document.documentElement.style.getPropertyValue('--vvh')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--vv-offset-top')).toBe('');

    unmount();
  });

  it('leaves a pinch-zoomed view alone', () => {
    const vv = createMockVisualViewport(669, 951);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(951, 669);
    setLayoutWidth(951);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    act(() => {
      vv.scale = 2;
      vv.width = 475;
      vv.height = 334;
      vv.fire('resize');
    });
    expect(document.documentElement.style.getPropertyValue('--vvh')).toBe('');
    expect(html().contains('side-rail')).toBe(true);

    unmount();
  });

  it('re-checks once the posture settles, even when no resize event follows', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const vv = createMockVisualViewport(678, 466);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    setLayoutWidth(466);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail')).toBe(true);

    // Unfold to portrait: the size changes but the insets still read the
    // cover's column when the only resize event arrives.
    act(() => {
      setViewport(669, 951);
      setLayoutWidth(669);
      vv.width = 669;
      vv.height = 951;
      window.dispatchEvent(new Event('resize'));
    });
    // The status bar moves to the top afterwards, with no further event.
    reportedInsets = { top: 54, right: 0, bottom: 20, left: 0 };
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(html().contains('side-rail')).toBe(false);
    expect(getSideRailActive()).toBe(false);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('re-reads the insets when the OS changes them without a resize', () => {
    let notify: (() => void) | null = null;
    const observe = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe = observe;
        disconnect() {}
        unobserve() {}
      }
    );
    const vv = createMockVisualViewport(678, 466);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    setLayoutWidth(466);
    reportedInsets = { top: 0, right: 0, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail')).toBe(false);
    expect(observe).toHaveBeenCalledWith(
      document.querySelector('[data-safe-area-probe]'),
      { box: 'border-box' }
    );

    act(() => {
      reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };
      notify?.();
    });
    expect(html().contains('side-rail')).toBe(true);

    unmount();
  });

  it('brings the rail back when the app returns to the foreground', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const vv = createMockVisualViewport(678, 466);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    setLayoutWidth(466);
    reportedInsets = { top: 0, right: 0, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail')).toBe(false);

    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(1000);
    });
    expect(html().contains('side-rail')).toBe(true);

    unmount();
  });

  it('moves the rail inside the usable edge while the column is hidden from the page', () => {
    // Device reading: 382px visual viewport in a 466px layout viewport.
    const vv = createMockVisualViewport(678, 382);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(382, 678);
    setLayoutWidth(466);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail')).toBe(true);
    expect(html().contains('side-rail-edge')).toBe(true);

    // The page gets the full width, column included: rail goes into the column.
    act(() => {
      setViewport(466, 678);
      vv.width = 466;
      window.dispatchEvent(new Event('resize'));
    });
    expect(html().contains('side-rail')).toBe(true);
    expect(html().contains('side-rail-edge')).toBe(false);

    unmount();
    expect(html().contains('side-rail-edge')).toBe(false);
  });

  it('does not mistake a pinch-zoomed viewport for a hidden column', () => {
    const vv = createMockVisualViewport(678, 466);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    setLayoutWidth(466);
    reportedInsets = { top: 0, right: 84, bottom: 34, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(html().contains('side-rail-edge')).toBe(false);

    act(() => {
      vv.scale = 2;
      vv.width = 233;
      vv.fire('resize');
    });
    expect(html().contains('side-rail')).toBe(true);
    expect(html().contains('side-rail-edge')).toBe(false);

    unmount();
  });

  it('removes the probe, class, and shared state on unmount', () => {
    const vv = createMockVisualViewport(678);
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    setViewport(466, 678);
    reportedInsets = { top: 0, right: 84, bottom: 0, left: 0 };

    const { unmount } = render(<VisualViewportSync />);
    expect(document.querySelectorAll('[data-safe-area-probe]')).toHaveLength(1);
    expect(getSideRailActive()).toBe(true);

    unmount();
    expect(document.querySelectorAll('[data-safe-area-probe]')).toHaveLength(0);
    expect(document.documentElement.classList.contains('side-rail')).toBe(false);
    expect(getSideRailActive()).toBe(false);
  });
});
