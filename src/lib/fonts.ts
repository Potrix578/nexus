/**
 * Geist + Geist Mono ship inside the bundle (@fontsource-variable), so the UI looks the same
 * offline and on machines without the fonts installed, and the Tauri CSP (`font-src 'self'`)
 * never has to allow a font CDN.
 */
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';

export const MONO_FONT_FAMILY = "'Geist Mono Variable', 'Cascadia Code', Consolas, monospace";
/** Used until Geist Mono has loaded, so canvas-measured widgets (xterm, Monaco) can re-measure. */
export const MONO_FONT_FALLBACK = "'Cascadia Code', Consolas, monospace";

export function loadMonoFont(): Promise<unknown> {
  return document.fonts.load("13px 'Geist Mono Variable'");
}

export function isMonoFontLoaded(): boolean {
  return document.fonts.check("13px 'Geist Mono Variable'");
}
