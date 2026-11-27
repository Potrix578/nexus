import { X } from 'lucide-react';

import { cn } from '@/design-system/cn';
import { useNexusStore } from '@/stores/useNexusStore';
import { XtermPane } from '@/features/terminals/XtermPane';

/** Terminal list + the active terminal. Shared by the Terminals page and the bottom dock. */
export function TerminalTabs({ compact = false }: { compact?: boolean }) {
  const { terminals, activeTerminalId, setActiveTerminalId, closeTerminal, restartTerminal } =
    useNexusStore();
  const active = terminals.find((t) => t.id === activeTerminalId) ?? terminals[0] ?? null;

  return (
    <div className="h-full min-h-0 flex">
      <div
        role="tablist"
        aria-orientation="vertical"
        className={cn(
          'shrink-0 border-r border-white/[0.07] bg-[#0A0A0A] overflow-y-auto p-1.5 space-y-0.5',
          compact ? 'w-44' : 'w-56',
        )}
      >
        {terminals.map((t) => {
          const on = t.id === active?.id;
          return (
            <div
              key={t.id}
              className={cn(
                'group h-7.5 pl-2.5 pr-1 flex items-center gap-1 rounded-[7px] border transition-colors',
                on
                  ? 'bg-white/[0.08] border-white/[0.15] text-[#FFFFFF]'
                  : 'border-transparent text-[#888888] hover:bg-white/[0.04] hover:text-[#FAFAFA]',
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setActiveTerminalId(t.id)}
                title={`${t.shell} — ${t.cwd}`}
                className="flex-1 min-w-0 h-full flex items-center gap-2 text-left text-[12px] font-mono cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={cn(
                    'w-1.5 h-1.5 rounded-full shrink-0',
                    t.running ? 'bg-white' : 'border border-[#525252]',
                  )}
                />
                <span className="truncate">{t.title}</span>
                {!t.running && <span className="text-[11px] text-[#808080] shrink-0">exited</span>}
              </button>
              <button
                type="button"
                onClick={() => void closeTerminal(t.id)}
                aria-label={`Close ${t.title}`}
                title="Close terminal"
                className={cn(
                  'w-5.5 h-5.5 shrink-0 flex items-center justify-center rounded-[5px] text-[#808080] hover:text-white hover:bg-white/[0.1] cursor-pointer focus-visible:opacity-100 transition-colors',
                  on ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                )}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex-1 min-w-0 min-h-0 bg-[#09090C]">
        {active && (
          <XtermPane
            key={active.id}
            terminalId={active.id}
            createdAt={active.created_at}
            running={active.running}
            onRestart={() => void restartTerminal(active.id)}
            autoFocus
          />
        )}
      </div>
    </div>
  );
}
