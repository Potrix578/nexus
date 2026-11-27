import { create } from 'zustand';

/** Open state of the keyboard-shortcuts dialog (toggled with `?` or from the command palette). */
export const useShortcutsDialog = create<{ open: boolean; setOpen: (v: boolean) => void }>(
  (set) => ({ open: false, setOpen: (open) => set({ open }) }),
);
