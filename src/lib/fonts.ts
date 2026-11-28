/**
 * Inter (with optical sizing, like SF Pro) + Geist Mono ship inside the bundle
 * (@fontsource-variable): the same pair as the website, so the app and the site read as one
 * product. Bundling keeps the UI identical offline, and the Tauri CSP (`font-src 'self'`) never
 * has to allow a font CDN.
 */
import '@fontsource-variable/inter/opsz.css';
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
