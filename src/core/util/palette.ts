import { parseColor, type RGB } from "./color";

/**
 * Cached reader for CSS custom properties. Reading getComputedStyle per cell per
 * frame is slow, so values are kept until the theme changes.
 */
const text = new Map<string, string>();
const parsed = new Map<string, RGB>();
let version = 0;

export function css(name: string): string {
  let v = text.get(name);
  if (v === undefined) {
    v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    text.set(name, v);
  }
  return v;
}

export function cssRGB(name: string): RGB {
  let v = parsed.get(name);
  if (!v) {
    v = parseColor(css(name));
    parsed.set(name, v);
  }
  return v;
}

/** Call after switching themes so cached colors are re-read. */
export function refreshPalette(): void {
  text.clear();
  parsed.clear();
  version++;
}

/** Changes whenever the theme does; lets renderers know their cached layers are out of date. */
export const paletteVersion = (): number => version;
