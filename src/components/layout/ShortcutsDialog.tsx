import { useEffect } from 'react';
import { ModalDialog } from '@/design-system/primitives';
import { useShortcutsDialog } from '@/stores/shortcutsDialogStore';

/** Every shortcut listed here is wired in AppShell, CommandPalette or WorkbenchView. */
const SHORTCUTS: Array<{ group: string; items: Array<[string[], string]> }> = [
  {
    group: 'General & Navigation',
    items: [
      [['Ctrl', 'K'], 'Command palette'],
      [['Ctrl', 'P'], 'Quick open file in worktree'],
      [['Ctrl', 'J'], 'Jump to a worktree'],
      [['Ctrl', '1'], 'Switch to Workspace'],
      [['Ctrl', '2'], 'Switch to DAG Studio'],
      [['?'], 'Show keyboard shortcuts'],
      [['Esc'], 'Close dialog or panel'],
    ],
  },
  {
    group: 'Layout',
    items: [
      [['Ctrl', 'B'], 'Toggle sidebar'],
      [['Ctrl', 'I'], 'Toggle right panel'],
      [['Ctrl', '`'], 'Toggle bottom panel'],
    ],
  },
  {
    group: 'Workspace & Files',
    items: [
      [['Ctrl', 'D'], 'Split terminal right'],
      [['Ctrl', 'Shift', 'D'], 'Split terminal down'],
      [['Ctrl', 'Shift', 'Z'], 'Maximize / restore active pane'],
      [['Ctrl', 'Tab'], 'Cycle tabs in focused pane'],
      [['Ctrl', 'W'], 'Close active pane tab'],
      [['Ctrl', 'Shift', 'N'], 'New isolated worktree'],
      [['Ctrl', 'Shift', 'F'], 'Search files in worktree'],
      [['Ctrl', 'F'], 'Find inside active terminal'],
      [['Ctrl', 'S'], 'Save open file or settings'],
    ],
  },
];

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ||
    // xterm and Monaco both capture keys through a hidden textarea; also skip their containers.
    Boolean(el.closest('.xterm, .monaco-editor'))
  );
}

export function ShortcutsDialog() {
  const { open, setOpen } = useShortcutsDialog();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      e.preventDefault();
      setOpen(!useShortcutsDialog.getState().open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  return (
    <ModalDialog
      open={open}
      onOpenChange={setOpen}
      title="Keyboard shortcuts"
      widthClass="max-w-md"
    >
      <div className="space-y-5">
        {SHORTCUTS.map((section) => (
          <section key={section.group}>
            <h3 className="text-[11.5px] text-[#808080] mb-1.5">{section.group}</h3>
            <ul className="divide-y divide-white/[0.06]">
              {section.items.map(([keys, label]) => (
                <li key={label} className="flex items-center justify-between py-2 text-[13px]">
                  <span className="text-[#D4D4D4]">{label}</span>
                  <span className="flex items-center gap-1">
                    {keys.map((k) => (
                      <kbd
                        key={k}
                        className="min-w-[22px] h-[22px] px-1.5 inline-flex items-center justify-center rounded-[5px] border border-white/[0.12] bg-white/[0.04] font-mono text-[11px] text-[#D4D4D4]"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </ModalDialog>
  );
}
