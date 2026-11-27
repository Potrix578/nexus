import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { cn } from '@/design-system/cn';

/**
 * Minimise / maximise / close for the undecorated window (`decorations: false` in
 * tauri.conf.json). Only rendered inside Tauri; the browser preview has no window to control.
 */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    const sync = () =>
      void win
        .isMaximized()
        .then((v) => !cancelled && setMaximized(v))
        .catch(() => {});

    sync();
    void win
      .onResized(sync)
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const base =
    'w-10 h-full flex items-center justify-center text-[#8E8E9C] cursor-default transition-colors focus-visible:outline-none focus-visible:bg-white/[0.12] focus-visible:text-[#FFFFFF] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60';

  return (
    <div className="flex items-stretch h-full -mr-3 ml-1 border-l border-white/[0.08]">
      <button
        type="button"
        aria-label="Minimize window"
        title="Minimize"
        onClick={() => void getCurrentWindow().minimize()}
        className={cn(base, 'hover:bg-white/[0.08] hover:text-[#FFFFFF]')}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 5.5h10" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
      <button
        type="button"
        aria-label={maximized ? 'Restore window' : 'Maximize window'}
        title={maximized ? 'Restore' : 'Maximize'}
        onClick={() => void getCurrentWindow().toggleMaximize()}
        className={cn(base, 'hover:bg-white/[0.08] hover:text-[#FFFFFF]')}
      >
        {maximized ? (
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <path d="M2.5 2.5V.5h7v7h-2" stroke="currentColor" strokeWidth="1" />
            <rect x=".5" y="2.5" width="7" height="7" stroke="currentColor" strokeWidth="1" />
          </svg>
        ) : (
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <rect x=".5" y=".5" width="9" height="9" stroke="currentColor" strokeWidth="1" />
          </svg>
        )}
      </button>
      <button
        type="button"
        aria-label="Close window"
        title="Close"
        onClick={() => void getCurrentWindow().close()}
        className={cn(base, 'hover:bg-[#DC2626] hover:text-white')}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M.5.5l9 9M9.5.5l-9 9" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
    </div>
  );
}
