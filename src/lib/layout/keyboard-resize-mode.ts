/**
 * The `interactive-widget` viewport setting decides whether the on-screen
 * keyboard resizes the page.
 *
 * The app ships with `resizes-content` so sheets sit above the keyboard. On a
 * foldable iPhone that setting has a failure mode: after a fold, unfold or
 * unlock, iOS can decide a keyboard covers the whole screen when none is
 * showing. The page's visible area drops to 0px tall and stays there, across
 * reloads, until the app is relaunched. With nothing "visible", every tap
 * misses and fixed chrome drifts with the scroll.
 *
 * `overlays-content` makes iOS stop sizing the page by the keyboard, which
 * clears that state at once. The real keyboard still needs `resizes-content`
 * while a text field has focus, so callers switch between the two.
 */
export type KeyboardResizeMode = "resizes-content" | "overlays-content";

const WIDGET_KEY = "interactive-widget";

function viewportMeta(doc: Document): HTMLMetaElement | null {
  return doc.querySelector<HTMLMetaElement>('meta[name="viewport"]');
}

/** The mode the viewport meta currently asks for, or null if it names none. */
export function readKeyboardResizeMode(doc: Document): string | null {
  const content = viewportMeta(doc)?.content ?? "";
  for (const part of content.split(",")) {
    const [key, value] = part.split("=").map((s) => s.trim());
    if (key === WIDGET_KEY && value) return value;
  }
  return null;
}

/**
 * Point the viewport meta at `mode`, leaving every other setting as it is.
 * Returns whether anything changed; a page with no viewport meta is left alone.
 */
export function setKeyboardResizeMode(doc: Document, mode: KeyboardResizeMode): boolean {
  const meta = viewportMeta(doc);
  if (!meta) return false;
  if (readKeyboardResizeMode(doc) === mode) return false;
  const others = meta.content
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s.split("=")[0].trim() !== WIDGET_KEY);
  meta.content = [...others, `${WIDGET_KEY}=${mode}`].join(", ");
  return true;
}

/**
 * True when the browser reports a real width but no visible height: the
 * signature of iOS sizing the page for a keyboard that is not there.
 */
export function isCollapsedViewport(size: {
  width: number;
  innerHeight: number;
  visualHeight: number;
}): boolean {
  if (!(size.width > 0)) return false;
  return !(size.innerHeight >= 1) || !(size.visualHeight >= 1);
}
