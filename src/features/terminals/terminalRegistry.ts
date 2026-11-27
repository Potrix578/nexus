/**
 * One xterm.js instance per PTY, for the lifetime of the PTY.
 *
 * Before this, every <XtermPane> created its own xterm. The Terminals page and the bottom dock
 * could both mount one for the same PTY, each sending its own size, so the shell kept redrawing
 * for the wrong width. Panes also re-fetched the scrollback on every remount while already
 * listening to live output, which printed the banner and prompt twice.
 *
 * Now a pane only *attaches* the shared instance's DOM node; whichever pane attached last owns it.
 */
import { Terminal, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';

import { isMonoFontLoaded, loadMonoFont, MONO_FONT_FALLBACK, MONO_FONT_FAMILY } from '@/lib/fonts';
import { nexusApi } from '@/services/ipc';
import { subscribeTerminalOutput } from '@/stores/terminalOutputBus';

const THEME: ITheme = {
  background: '#09090C',
  foreground: '#ECECF2',
  cursor: '#F4F4F6',
  cursorAccent: '#09090C',
  selectionBackground: 'rgba(244, 244, 246, 0.22)',
  black: '#18181F',
  red: '#F87171',
  green: '#4ADE80',
  yellow: '#FBBF24',
  blue: '#60A5FA',
  magenta: '#C084FC',
  cyan: '#38BDF8',
  white: '#E4E4EC',
  brightBlack: '#6E6E7E',
  brightRed: '#FCA5A5',
  brightGreen: '#86EFAC',
  brightYellow: '#FDE68A',
  brightBlue: '#93C5FD',
  brightMagenta: '#D8B4FE',
  brightCyan: '#7DD3FC',
  brightWhite: '#FFFFFF',
};

interface Entry {
  term: Terminal;
  fit: FitAddon;
  search: SearchAddon;
  /** Owned by the registry and moved between panes; xterm is opened into it exactly once. */
  host: HTMLDivElement;
  opened: boolean;
  owner: symbol | null;
  /** True while replaying the backend scrollback; live chunks are dropped meanwhile (see below). */
  seeding: boolean;
  /** Last size sent to the PTY, so unchanged sizes are not re-sent (ConPTY redraws on each). */
  ptyCols: number;
  ptyRows: number;
}

const entries = new Map<string, Entry>();
/** Output that arrived before any pane created the xterm for that PTY. */
const early = new Map<string, string[]>();
const MAX_EARLY_CHUNKS = 4000;
const PAGE_LOADED_AT = Date.now();
let currentTerminalFontSize = 12;

subscribeTerminalOutput((id, data) => {
  const entry = entries.get(id);
  if (entry) {
    if (!entry.seeding) entry.term.write(data);
    return;
  }
  let chunks = early.get(id);
  if (!chunks) {
    chunks = [];
    early.set(id, chunks);
  }
  chunks.push(data);
  if (chunks.length > MAX_EARLY_CHUNKS) chunks.splice(0, chunks.length - MAX_EARLY_CHUNKS);
});

function createEntry(id: string, createdAt: string): Entry {
  const term = new Terminal({
    cursorBlink: true,
    cursorStyle: 'bar',
    fontSize: currentTerminalFontSize,
    lineHeight: 1.35,
    // xterm measures glyphs per font change: start on the fallback and switch once Geist Mono loads.
    fontFamily: isMonoFontLoaded() ? MONO_FONT_FAMILY : MONO_FONT_FALLBACK,
    theme: THEME,
    scrollback: 5000,
    allowProposedApi: false,
  });
  const fit = new FitAddon();
  const search = new SearchAddon();
  term.loadAddon(fit);
  term.loadAddon(search);
  term.loadAddon(new WebLinksAddon());

  const host = document.createElement('div');
  host.style.width = '100%';
  host.style.height = '100%';

  const entry: Entry = {
    term,
    fit,
    search,
    host,
    opened: false,
    owner: null,
    seeding: false,
    ptyCols: 0,
    ptyRows: 0,
  };
  entries.set(id, entry);

  term.onData((data) => {
    void nexusApi.writeTerminal(id, data).catch(() => {});
  });

  const buffered = early.get(id) ?? [];
  early.delete(id);

  if (Date.parse(createdAt) >= PAGE_LOADED_AT) {
    // Created after this page subscribed to events, so `buffered` holds every byte it printed.
    for (const chunk of buffered) term.write(chunk);
  } else {
    // The PTY predates this page (e.g. a webview reload): replay the backend's scrollback.
    // Live chunks that arrive during the fetch are dropped because the scrollback may already
    // contain them, and printing a prompt twice is worse than skipping a few milliseconds.
    entry.seeding = true;
    void nexusApi
      .getTerminalScrollback(id)
      .then((buf) => {
        if (entries.get(id) === entry && buf) term.write(buf);
      })
      .catch(() => {
        for (const chunk of buffered) term.write(chunk);
      })
      .finally(() => {
        entry.seeding = false;
      });
  }

  if (!isMonoFontLoaded()) {
    void loadMonoFont().then(() => {
      if (entries.get(id) !== entry) return;
      term.options.fontFamily = MONO_FONT_FAMILY;
      fitTerminal(id);
    });
  }

  return entry;
}

/** Shows the PTY's xterm inside `container`, taking it over from any other pane. */
export function attachTerminal(
  id: string,
  createdAt: string,
  container: HTMLElement,
  owner: symbol,
  focus: boolean,
): void {
  const entry = entries.get(id) ?? createEntry(id, createdAt);
  entry.owner = owner;
  container.appendChild(entry.host);
  if (!entry.opened) {
    entry.term.open(entry.host);
    entry.opened = true;
  }
  fitTerminal(id);
  entry.term.refresh(0, entry.term.rows - 1);
  if (focus) entry.term.focus();
}

/** Removes the xterm from the DOM if `owner` still holds it; the PTY and its buffer live on. */
export function detachTerminal(id: string, owner: symbol): void {
  const entry = entries.get(id);
  if (!entry || entry.owner !== owner) return;
  entry.owner = null;
  entry.host.remove();
}

export function fitTerminal(id: string): void {
  const entry = entries.get(id);
  if (!entry || !entry.opened || !entry.host.isConnected) return;
  const dims = entry.fit.proposeDimensions();
  // Hidden or zero-sized containers propose NaN/0; resizing the PTY to that garbles the shell.
  if (!dims || !Number.isFinite(dims.cols) || !Number.isFinite(dims.rows)) return;
  if (dims.cols < 2 || dims.rows < 1) return;

  if (dims.cols !== entry.term.cols || dims.rows !== entry.term.rows) {
    entry.term.resize(dims.cols, dims.rows);
  }
  if (dims.cols !== entry.ptyCols || dims.rows !== entry.ptyRows) {
    entry.ptyCols = dims.cols;
    entry.ptyRows = dims.rows;
    void nexusApi.resizeTerminal(id, dims.cols, dims.rows).catch(() => {});
  }
}

export function markTerminalExited(id: string, exitCode: number | null): void {
  const note = `\r\n\x1b[90m[process exited${exitCode === null ? '' : ` with code ${exitCode}`}]\x1b[0m\r\n`;
  const entry = entries.get(id);
  if (entry) {
    entry.term.write(note);
    return;
  }
  const chunks = early.get(id) ?? [];
  chunks.push(note);
  early.set(id, chunks);
}

export function disposeTerminal(id: string): void {
  entries.get(id)?.term.dispose();
  entries.delete(id);
  early.delete(id);
}

export function clearTerminal(id: string): void {
  const entry = entries.get(id);
  if (!entry) return;
  entry.term.clear();
  entry.term.focus();
}

export function focusTerminal(id: string): void {
  entries.get(id)?.term.focus();
}

export function searchTerminal(
  id: string,
  query: string,
  direction: 'next' | 'prev' = 'next',
): boolean {
  const entry = entries.get(id);
  if (!entry) return false;
  if (!query) {
    entry.search.clearDecorations();
    return false;
  }
  return direction === 'prev'
    ? entry.search.findPrevious(query, { caseSensitive: false })
    : entry.search.findNext(query, { caseSensitive: false });
}

export function clearTerminalSearch(id: string): void {
  entries.get(id)?.search.clearDecorations();
}

export function setAllTerminalsFontSize(size: number): void {
  const clamped = Math.max(10, Math.min(22, Math.round(size)));
  currentTerminalFontSize = clamped;
  for (const [id, entry] of entries.entries()) {
    if (entry.term.options.fontSize !== clamped) {
      entry.term.options.fontSize = clamped;
      fitTerminal(id);
    }
  }
}
