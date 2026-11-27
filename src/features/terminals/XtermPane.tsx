import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Eraser, RotateCw, Search, X } from 'lucide-react';

import { cn } from '@/design-system/cn';
import {
  attachTerminal,
  clearTerminal,
  clearTerminalSearch,
  detachTerminal,
  fitTerminal,
  focusTerminal,
  searchTerminal,
} from '@/features/terminals/terminalRegistry';

/** Hosts the shared xterm instance of one PTY (see terminalRegistry) with search, clear & restart controls. */
export function XtermPane({
  terminalId,
  createdAt,
  autoFocus = false,
  running = true,
  onRestart,
}: {
  terminalId: string;
  createdAt: string;
  autoFocus?: boolean;
  running?: boolean;
  onRestart?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [noMatch, setNoMatch] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const owner = Symbol(terminalId);
    attachTerminal(terminalId, createdAt, el, owner, autoFocus);

    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitTerminal(terminalId));
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTerminalSearch(terminalId);
      detachTerminal(terminalId, owner);
    };
  }, [terminalId, createdAt, autoFocus]);

  const openSearch = useCallback(() => {
    setSearchOpen(true);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
  }, []);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setNoMatch(false);
    clearTerminalSearch(terminalId);
    focusTerminal(terminalId);
  }, [terminalId]);

  const runSearch = useCallback(
    (query: string, direction: 'next' | 'prev' = 'next') => {
      if (!query) {
        clearTerminalSearch(terminalId);
        setNoMatch(false);
        return;
      }
      const found = searchTerminal(terminalId, query, direction);
      setNoMatch(!found);
    },
    [terminalId],
  );

  return (
    <div
      className="group relative w-full h-full bg-[#09090C] overflow-hidden"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          e.stopPropagation();
          openSearch();
        }
      }}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Unobtrusive Top-Right Terminal Tools & Inline Search */}
      <div
        className={cn(
          'absolute top-2 right-2.5 z-20 flex items-center gap-1 transition-opacity duration-150',
          searchOpen || !running
            ? 'opacity-100'
            : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
        )}
      >
        {searchOpen ? (
          <div className="flex items-center gap-1 px-2 h-7.5 rounded-[8px] bg-[#131318]/95 border border-white/[0.16] shadow-[0_10px_28px_rgba(0,0,0,0.75)] backdrop-blur-md">
            <Search className="w-3 h-3 text-[#8E8E9C] shrink-0" aria-hidden="true" />
            <input
              ref={searchInputRef}
              value={searchQuery}
              aria-label="Search terminal output"
              placeholder="Find in terminal…"
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => {
                const v = e.target.value;
                setSearchQuery(v);
                runSearch(v, 'next');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  closeSearch();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  runSearch(searchQuery, e.shiftKey ? 'prev' : 'next');
                }
              }}
              className={cn(
                'w-40 bg-transparent text-[11.5px] font-mono focus:outline-none placeholder:text-[#747484]',
                noMatch && searchQuery ? 'text-[#FCA5A5]' : 'text-[#F4F4F6]',
              )}
            />
            <button
              type="button"
              aria-label="Previous match"
              title="Previous match (Shift+Enter)"
              disabled={!searchQuery}
              onClick={() => runSearch(searchQuery, 'prev')}
              className="w-5.5 h-5.5 rounded-[5px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.1] disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next match"
              title="Next match (Enter)"
              disabled={!searchQuery}
              onClick={() => runSearch(searchQuery, 'next')}
              className="w-5.5 h-5.5 rounded-[5px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.1] disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Close terminal search"
              onClick={closeSearch}
              className="w-5.5 h-5.5 rounded-[5px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.1] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-0.5 p-0.5 rounded-[8px] bg-[#131318]/90 border border-white/[0.13] shadow-[0_8px_24px_rgba(0,0,0,0.65)] backdrop-blur-md">
            <button
              type="button"
              aria-label="Search terminal output"
              title="Search output (Ctrl+F)"
              onClick={openSearch}
              className="w-6.5 h-6.5 rounded-[6px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.1] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Clear terminal buffer"
              title="Clear buffer"
              onClick={() => clearTerminal(terminalId)}
              className="w-6.5 h-6.5 rounded-[6px] flex items-center justify-center text-[#A4A4B2] hover:text-white hover:bg-white/[0.1] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {onRestart && (
              <button
                type="button"
                aria-label="Restart terminal shell"
                title="Restart shell"
                onClick={onRestart}
                className={cn(
                  'h-6.5 rounded-[6px] flex items-center justify-center gap-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                  running
                    ? 'w-6.5 text-[#A4A4B2] hover:text-white hover:bg-white/[0.1]'
                    : 'px-2 bg-[#F4F4F6] text-[#060608] font-medium text-[11px] hover:bg-white',
                )}
              >
                <RotateCw className="w-3 h-3" aria-hidden="true" />
                {!running && <span>Restart</span>}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
