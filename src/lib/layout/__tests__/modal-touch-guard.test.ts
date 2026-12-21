import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installModalTouchGuard } from '@/lib/layout/modal-touch-guard';

/*
 * jsdom has no layout or native scrolling: lists get a fake scroll range, and
 * "the page scrolled" is stood in for by whether the touchmove's default was
 * prevented (that is what stops iOS from scrolling the page).
 */

function touch(target: Element, type: 'touchstart' | 'touchmove' | 'touchend', y: number, x = 100) {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
  target.dispatchEvent(ev);
  return ev;
}

/** Gives `el` a scroll range of `max` px that clamps like a browser. */
function makeScrollable(el: HTMLElement, max: number, axis: 'y' | 'x' = 'y') {
  let pos = 0;
  const [size, client, prop] = axis === 'y'
    ? ['scrollHeight', 'clientHeight', 'scrollTop']
    : ['scrollWidth', 'clientWidth', 'scrollLeft'];
  if (axis === 'y') el.style.overflowY = 'auto';
  else el.style.overflowX = 'auto';
  Object.defineProperty(el, size, { configurable: true, value: 100 + max });
  Object.defineProperty(el, client, { configurable: true, value: 100 });
  Object.defineProperty(el, prop, {
    configurable: true,
    get: () => pos,
    set: (v: number) => { pos = Math.max(0, Math.min(max, v)); },
  });
}

describe('modal touch guard', () => {
  let remove: () => void;
  let clock = 0;
  let frames: FrameRequestCallback[] = [];
  let page: HTMLElement;
  let modal: HTMLElement;
  let header: HTMLElement;
  let list: HTMLElement;
  let row: HTMLButtonElement;
  let search: HTMLInputElement;

  const runFrames = (count: number, ms = 16) => {
    for (let i = 0; i < count; i++) {
      clock += ms;
      const pending = frames;
      frames = [];
      pending.forEach((cb) => cb(clock));
    }
  };

  beforeEach(() => {
    clock = 1000;
    frames = [];
    vi.spyOn(window.performance, 'now').mockImplementation(() => clock);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { frames.push(cb); return frames.length; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => { frames = []; });

    document.body.innerHTML = `
      <main id="page"><p>page</p></main>
      <div id="modal" role="dialog" aria-modal="true">
        <div id="header"><input id="search" aria-label="Search foods" /></div>
        <div id="list"><button id="row" type="button">Banana</button></div>
      </div>`;
    page = document.getElementById('page')!;
    modal = document.getElementById('modal')!;
    header = document.getElementById('header')!;
    list = document.getElementById('list')!;
    row = document.getElementById('row') as HTMLButtonElement;
    search = document.getElementById('search') as HTMLInputElement;
    makeScrollable(list, 1000);
    remove = installModalTouchGuard(document);
  });

  afterEach(() => {
    remove();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('leaves the page alone while no popup is open', () => {
    modal.remove();
    touch(page, 'touchstart', 300);
    expect(touch(page, 'touchmove', 250).defaultPrevented).toBe(false);
  });

  it('keeps a swipe that starts outside any list from scrolling the page', () => {
    touch(header, 'touchstart', 300);
    expect(touch(header, 'touchmove', 250).defaultPrevented).toBe(true);
    expect(touch(header, 'touchmove', 200).defaultPrevented).toBe(true);
  });

  it('keeps a swipe on the page behind an open popup from scrolling it', () => {
    touch(page, 'touchstart', 300);
    expect(touch(page, 'touchmove', 250).defaultPrevented).toBe(true);
  });

  it('lets a list scroll natively while the keyboard is down', () => {
    touch(row, 'touchstart', 300);
    expect(touch(row, 'touchmove', 250).defaultPrevented).toBe(false);
    expect(touch(row, 'touchmove', 200).defaultPrevented).toBe(false);
  });

  it('stops a swipe past the top of a list from reaching the page', () => {
    touch(row, 'touchstart', 300);
    expect(touch(row, 'touchmove', 350).defaultPrevented).toBe(true);
  });

  it('scrolls the list itself while the keyboard is up, and holds the page', () => {
    search.focus();
    touch(row, 'touchstart', 300);
    expect(touch(row, 'touchmove', 280).defaultPrevented).toBe(true);
    expect(touch(row, 'touchmove', 240).defaultPrevented).toBe(true);
    expect(list.scrollTop).toBe(60);
    touch(row, 'touchmove', 270);
    expect(list.scrollTop).toBe(30);
    // Outside a list nothing moves, keyboard or not.
    touch(row, 'touchend', 270);
    touch(header, 'touchstart', 300);
    expect(touch(header, 'touchmove', 250).defaultPrevented).toBe(true);
    expect(list.scrollTop).toBe(30);
  });

  it('carries a flick on with momentum, and a tap that stops it does not click', () => {
    search.focus();
    const onClick = vi.fn();
    row.addEventListener('click', onClick);

    touch(row, 'touchstart', 400);
    for (let y = 380; y >= 200; y -= 20) {
      clock += 16;
      touch(row, 'touchmove', y);
    }
    const released = list.scrollTop;
    touch(row, 'touchend', 200);
    runFrames(10);
    expect(list.scrollTop).toBeGreaterThan(released);

    // Tap to stop the fling: it stops, and the tap does not log the row.
    const stoppedAt = list.scrollTop;
    touch(row, 'touchstart', 300);
    touch(row, 'touchend', 300);
    row.click();
    runFrames(5);
    expect(onClick).not.toHaveBeenCalled();
    expect(list.scrollTop).toBe(stoppedAt);

    // The next tap is an ordinary tap.
    touch(row, 'touchstart', 300);
    touch(row, 'touchend', 300);
    row.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps a flick going when the first frame is stamped before the release', () => {
    search.focus();
    touch(row, 'touchstart', 400);
    for (let y = 360; y >= 240; y -= 40) {
      clock += 12;
      touch(row, 'touchmove', y);
    }
    touch(row, 'touchend', 240);
    const released = list.scrollTop;
    // Browsers stamp a frame with its start time, which can be a few ms
    // before the touchend was handled.
    const pending = frames;
    frames = [];
    pending.forEach((cb) => cb(clock - 4));
    runFrames(10);
    expect(list.scrollTop).toBeGreaterThan(released + 50);
  });

  it('leaves sideways scrolling rows to the browser', () => {
    const chips = document.createElement('div');
    const chip = document.createElement('button');
    chips.appendChild(chip);
    header.appendChild(chips);
    makeScrollable(chips, 200, 'x');
    touch(chip, 'touchstart', 300, 200);
    expect(touch(chip, 'touchmove', 302, 150).defaultPrevented).toBe(false);
  });

  it('lets range sliders and horizontal text-input drags keep native touch handling', () => {
    const slider = document.createElement('input');
    slider.type = 'range';
    header.appendChild(slider);

    touch(slider, 'touchstart', 300, 100);
    expect(touch(slider, 'touchmove', 300, 160).defaultPrevented).toBe(false);
    touch(slider, 'touchend', 300, 160);

    search.focus();
    touch(search, 'touchstart', 300, 120);
    expect(touch(search, 'touchmove', 301, 180).defaultPrevented).toBe(false);
    touch(search, 'touchend', 301, 180);
  });

  it('attaches the non-passive touchmove listener only while a modal is open and stops flings on close', async () => {
    remove();
    document.body.innerHTML = `<main id="page"><p>page</p></main>`;
    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');

    remove = installModalTouchGuard(document);
    expect(addSpy.mock.calls.filter(([type]) => type === 'touchmove')).toHaveLength(0);

    // Mounting a modal attaches the non-passive touchmove guard.
    const dynamicModal = document.createElement('div');
    dynamicModal.setAttribute('aria-modal', 'true');
    const dynamicList = document.createElement('div');
    const dynamicRow = document.createElement('button');
    const dynamicInput = document.createElement('input');
    dynamicList.appendChild(dynamicRow);
    dynamicModal.append(dynamicInput, dynamicList);
    makeScrollable(dynamicList, 1000);
    document.body.appendChild(dynamicModal);
    await Promise.resolve();
    expect(addSpy.mock.calls.filter(([type]) => type === 'touchmove')).toHaveLength(1);

    // Start a fling, then close the modal: fling must stop and touchmove detach.
    dynamicInput.focus();
    touch(dynamicRow, 'touchstart', 400);
    for (let y = 360; y >= 220; y -= 35) {
      clock += 16;
      touch(dynamicRow, 'touchmove', y);
    }
    touch(dynamicRow, 'touchend', 220);
    expect(frames.length).toBeGreaterThan(0);

    dynamicModal.remove();
    await Promise.resolve();
    expect(removeSpy.mock.calls.filter(([type]) => type === 'touchmove')).toHaveLength(1);
    expect(frames).toHaveLength(0);
  });

  it('removes every listener when uninstalled', () => {
    remove();
    touch(header, 'touchstart', 300);
    expect(touch(header, 'touchmove', 250).defaultPrevented).toBe(false);
    remove = () => {};
  });
});
