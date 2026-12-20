import { afterEach, describe, expect, it } from 'vitest';
import {
  isCollapsedViewport,
  readKeyboardResizeMode,
  setKeyboardResizeMode,
} from '../keyboard-resize-mode';

function addViewportMeta(content: string) {
  const meta = document.createElement('meta');
  meta.name = 'viewport';
  meta.content = content;
  document.head.appendChild(meta);
  return meta;
}

describe('keyboard resize mode', () => {
  afterEach(() => {
    document.head.querySelectorAll('meta[name="viewport"]').forEach((el) => el.remove());
  });

  it('reads the mode the viewport meta asks for', () => {
    addViewportMeta('width=device-width, viewport-fit=cover, interactive-widget=resizes-content');
    expect(readKeyboardResizeMode(document)).toBe('resizes-content');
  });

  it('reads no mode when the meta names none or is missing', () => {
    expect(readKeyboardResizeMode(document)).toBeNull();
    addViewportMeta('width=device-width, initial-scale=1');
    expect(readKeyboardResizeMode(document)).toBeNull();
  });

  it('switches the mode and keeps every other setting', () => {
    const meta = addViewportMeta(
      'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content'
    );
    expect(setKeyboardResizeMode(document, 'overlays-content')).toBe(true);
    expect(meta.content).toBe(
      'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=overlays-content'
    );
  });

  it('leaves the meta untouched when the mode already matches', () => {
    const meta = addViewportMeta('width=device-width,interactive-widget=overlays-content');
    expect(setKeyboardResizeMode(document, 'overlays-content')).toBe(false);
    expect(meta.content).toBe('width=device-width,interactive-widget=overlays-content');
  });

  it('does nothing on a page with no viewport meta', () => {
    expect(setKeyboardResizeMode(document, 'overlays-content')).toBe(false);
    expect(document.head.querySelector('meta[name="viewport"]')).toBeNull();
  });

  it('calls a viewport collapsed only when it has width but no height', () => {
    // Readings from an iPhone Duo stuck after an unfold.
    expect(isCollapsedViewport({ width: 951, innerHeight: 0, visualHeight: 0 })).toBe(true);
    expect(isCollapsedViewport({ width: 466, innerHeight: -33554432, visualHeight: 0 })).toBe(true);
    expect(isCollapsedViewport({ width: 951, innerHeight: 669, visualHeight: 0 })).toBe(true);
    // Healthy, and keyboard up.
    expect(isCollapsedViewport({ width: 951, innerHeight: 669, visualHeight: 669 })).toBe(false);
    expect(isCollapsedViewport({ width: 466, innerHeight: 306, visualHeight: 306 })).toBe(false);
    // Not laid out at all.
    expect(isCollapsedViewport({ width: 0, innerHeight: 0, visualHeight: 0 })).toBe(false);
  });
});
