import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SIDE_RAIL_GAP_PX, SIDE_RAIL_WIDTH_PX } from '@/lib/layout/side-rail';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

function extractRuleBlock(css: string, selector: string, from = 0): string {
  const idx = css.indexOf(selector, from);
  if (idx === -1) return '';
  const openBrace = css.indexOf('{', idx);
  if (openBrace === -1) return '';
  let depth = 0;
  for (let i = openBrace; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(openBrace, i + 1);
    }
  }
  return '';
}

/*
 * jsdom has no layout engine, so these pin the CSS contract the side-rail
 * layout depends on: sheets never extend under a right-hand OS status column,
 * the rail is placed from env() rather than a hard-coded inset, and the food
 * search sheet stays scrollable above the keyboard.
 */
describe('side-rail layout CSS contract', () => {
  const globalsCss = read('src/app/globals.css');

  it('lays every popup out beside the status column while its backdrop still covers it', () => {
    const block = extractRuleBlock(globalsCss, 'html.side-rail :is(.modal-viewport-overlay, .side-rail-overlay) {');
    // Transparent borders: the panel lays out beside the column, the backdrop
    // paints under the border, and a tap there hits the overlay (closes it).
    expect(block).toMatch(/border-left:\s*env\(safe-area-inset-left[^;]*solid transparent/);
    expect(block).toMatch(/border-right:\s*env\(safe-area-inset-right[^;]*solid transparent/);
    expect(block).not.toMatch(/(^|[\s;{])(left|right):/m);
  });

  it('uses the shared overlay classes on every full-screen popup', () => {
    const files = fs
      .readdirSync(path.join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
    const unbounded: string[] = [];
    for (const rel of files) {
      const src = read(path.join('src', rel));
      for (const m of src.matchAll(/className=\{?[`"]([^`"]*\bfixed inset-0\b[^`"]*)[`"]/g)) {
        const cls = m[1];
        if (/\b(modal-viewport-overlay|side-rail-overlay)\b/.test(cls)) continue;
        // Decorative layers and the date picker's plain backdrop may cover the column.
        if (/\bpointer-events-none\b/.test(cls) || /bg-black\/45 sm:bg-transparent/.test(cls)) continue;
        unbounded.push(`${rel}: ${cls.slice(0, 60)}`);
      }
    }
    expect(unbounded).toEqual([]);
    expect(read('src/components/log/date-picker-popover.tsx')).toContain('side-rail-popover fixed inset-x-4');
    const popover = extractRuleBlock(globalsCss, 'html.side-rail .side-rail-popover {');
    expect(popover).toMatch(/right:\s*calc\(env\(safe-area-inset-right[^;]*\+ 1rem\)/);
  });

  it('lifts the page above the rail while it holds a popup', () => {
    // The page wrapper has a view-transition-name, so popups rendered inside
    // it share a stacking context below the rail (z-40) unless it is lifted.
    const block = extractRuleBlock(globalsCss, 'html.side-rail [data-shell-layout="side-rail"] > main:has([aria-modal="true"]) {');
    expect(Number(block.match(/z-index:\s*(\d+)/)?.[1])).toBeGreaterThan(40);
    expect(read('src/components/shell/side-rail-nav.tsx')).toMatch(/side-rail-chrome fixed z-40 /);
    expect(read('src/components/motion/motion-primitives.tsx')).toMatch(/<motion\.main[\s\S]*viewTransitionName: "route-stage"/);
  });

  it('pins the rail to the visible area rather than the layout viewport', () => {
    // iOS can leave the visible area shorter than or panned within the layout
    // viewport. VisualViewportSync then publishes it as --vv-offset-top/--vvh;
    // with neither set, these reduce to the full viewport.
    const chrome = extractRuleBlock(globalsCss, '\n  .side-rail-chrome {');
    expect(chrome).toMatch(/top:\s*calc\(var\(--vv-offset-top, 0px\) \+ /);
    expect(chrome).toMatch(/bottom:\s*calc\(100% - var\(--vv-offset-top, 0px\) - var\(--vvh, 100%\) \+ /);
  });

  it('keeps the page from bouncing in the side-rail layout', () => {
    const block = extractRuleBlock(globalsCss, 'html.side-rail, html.side-rail body {');
    expect(block).toMatch(/overscroll-behavior-y:\s*none/);
  });

  it('holds the page still while any popup is open', () => {
    const block = extractRuleBlock(globalsCss, 'html.side-rail:has(:modal, [aria-modal="true"]) {');
    expect(block).toMatch(/overflow:\s*hidden/);
    // The lock keys on aria-modal, so every dialog must declare it.
    const files = fs
      .readdirSync(path.join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
    const missing = files.filter((rel) => {
      const src = read(path.join('src', rel));
      const dialogs = (src.match(/role="dialog"/g) ?? []).length;
      return dialogs > 0 && (src.match(/aria-modal="true"/g) ?? []).length < dialogs;
    });
    expect(missing).toEqual([]);
  });

  it('compacts the food search header on the cover while the keyboard is up', () => {
    const at = globalsCss.indexOf('html.side-rail.keyboard-open .modal-viewport-keyboard-fill .keyboard-compact-hide {');
    expect(at).toBeGreaterThan(-1);
    expect(globalsCss.lastIndexOf('@media (max-width: 639px)', at)).toBeGreaterThan(globalsCss.lastIndexOf('@media (min-width: 640px)', at));
    expect(extractRuleBlock(globalsCss, 'html.side-rail.keyboard-open .modal-viewport-keyboard-fill .keyboard-compact-hide {')).toMatch(/display:\s*none/);
    const drawer = read('src/components/logging/food-search-drawer.tsx');
    expect(drawer.match(/keyboard-compact-hide/g)).toHaveLength(2);
  });

  it('hides the rail together with the bottom bars while the keyboard is open', () => {
    expect(globalsCss).toMatch(/html\.keyboard-open \.side-rail-chrome\s*\{[^}]*visibility:\s*hidden/);
  });

  it('keeps the food search sheet pinned and its results scrollable above the keyboard in wide rail postures', () => {
    const wide = globalsCss.indexOf('@media (min-width: 640px) {\n    html.side-rail.keyboard-open');
    expect(wide).toBeGreaterThan(-1);
    const overlay = extractRuleBlock(globalsCss, 'html.side-rail.keyboard-open .modal-viewport-keyboard-fill {', wide);
    expect(overlay).toMatch(/justify-content:\s*flex-start/);
    expect(overlay).toMatch(/padding-top:\s*max\([^;]*env\(safe-area-inset-top/);

    const sheet = extractRuleBlock(globalsCss, 'html.side-rail.keyboard-open .modal-viewport-keyboard-fill > .modal-viewport-sheet {', wide);
    expect(sheet).toMatch(/max-height:\s*100%/);

    const results = extractRuleBlock(globalsCss, 'html.side-rail.keyboard-open .modal-viewport-keyboard-fill .modal-viewport-scroll {', wide);
    expect(results).toMatch(/min-height:\s*0/);
    expect(results).toMatch(/max-height:\s*none/);

    const drawer = read('src/components/logging/food-search-drawer.tsx');
    expect(drawer).toMatch(/className="modal-viewport-overlay modal-viewport-keyboard-fill /);
    expect(drawer).toMatch(/data-testid="food-search-results"\s+className="modal-viewport-scroll /);
  });

  it('centres the rail inside the status column, anchored to its foot, below the status section', () => {
    const rail = read('src/components/shell/side-rail-nav.tsx');
    expect(rail).toContain('right-[calc((env(safe-area-inset-right)-var(--side-rail-width))/2)]');
    expect(rail).toMatch(/side-rail-chrome fixed [^"]*flex-col justify-end/);
    // Top and bottom come from globals.css so they can follow the visible area.
    expect(rail).not.toMatch(/side-rail-chrome[^"]*\b(top|bottom)-\[/);
    const chrome = extractRuleBlock(globalsCss, '\n  .side-rail-chrome {');
    expect(chrome).toMatch(/top:\s*calc\([^;]*env\(safe-area-inset-top[^;]*var\(--side-rail-status-clearance\)\)/);
    expect(chrome).toMatch(/bottom:\s*calc\([^;]*env\(safe-area-inset-bottom[^;]*var\(--side-rail-gap\)\)/);
    expect(rail).toMatch(/max-h-full overflow-y-auto/);

    const rootVars = extractRuleBlock(globalsCss, ':root {');
    // Measured on an iPhone Duo: the status area ends above 240px on the folded
    // cover (200px unfolded in landscape). The allowance must cover it.
    const clearance = Number(rootVars.match(/--side-rail-status-clearance:\s*(\d+)px/)?.[1]);
    expect(clearance).toBeGreaterThanOrEqual(240);
    // Must match SIDE_RAIL_WIDTH_PX (52px) and SIDE_RAIL_GAP_PX (8px).
    expect(rootVars).toMatch(/--side-rail-width:\s*3\.25rem/);
    expect(SIDE_RAIL_WIDTH_PX).toBe(3.25 * 16);
    expect(rootVars).toMatch(/--side-rail-gap:\s*0\.5rem/);
    expect(SIDE_RAIL_GAP_PX).toBe(0.5 * 16);
  });

  it('moves the rail just inside the usable edge when the column is hidden from the page', () => {
    const rail = extractRuleBlock(globalsCss, 'html.side-rail.side-rail-edge .side-rail-chrome {');
    expect(rail).toMatch(/right:\s*calc\(env\(safe-area-inset-right[^;]*\+ var\(--side-rail-gap\)\)/);
    expect(rail).toMatch(/top:\s*calc\(var\(--vv-offset-top, 0px\) \+ env\(safe-area-inset-top[^;]*\+ var\(--side-rail-gap\)\)/);

    const content = extractRuleBlock(globalsCss, 'html.side-rail.side-rail-edge [data-shell-layout="side-rail"] {');
    expect(content).toMatch(/padding-right:\s*calc\(env\(safe-area-inset-right[^;]*var\(--side-rail-width\)[^;]*var\(--side-rail-gap\)\)/);

    const toast = extractRuleBlock(globalsCss, 'html.side-rail.side-rail-edge .side-rail-toast-region {');
    expect(toast).toMatch(/padding-right:\s*calc\(var\(--side-rail-width\)/);
    const edgePopover = extractRuleBlock(globalsCss, 'html.side-rail.side-rail-edge .side-rail-popover {');
    expect(edgePopover).toMatch(/right:\s*calc\(env\(safe-area-inset-right[^;]*var\(--side-rail-width\)[^;]*var\(--side-rail-gap\)/);
    expect(read('src/components/shell/undo-toast.tsx')).toContain('"side-rail-toast-region ');
    expect(read('src/components/shell/pwa-register.tsx')).toContain('side-rail-overlay side-rail-toast-region ');
    expect(read('src/components/shell/app-shell.tsx')).toMatch(/data-shell-layout=\{isSideRail \? "side-rail"/);
  });

  it('keeps main content and toasts out of the status column, using env() rather than a fixed inset', () => {
    const rail = read('src/components/shell/side-rail-nav.tsx');
    const shell = read('src/components/shell/app-shell.tsx');
    expect(shell).toMatch(/isSideRail\s*\?\s*"pr-\[env\(safe-area-inset-right\)\]/);
    expect(read('src/components/shell/undo-toast.tsx')).toContain('right-[env(safe-area-inset-right)]');

    const sources = [
      globalsCss,
      rail,
      shell,
      read('src/components/shell/visual-viewport-sync.tsx'),
      read('src/lib/layout/side-rail.ts'),
    ].join('\n');
    expect(sources).not.toMatch(/\b84(px|pt)\b/);
  });
});
