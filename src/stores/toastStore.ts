import { create } from 'zustand';

export type ToastTone = 'default' | 'success' | 'error' | 'attention';

export interface ToastAction {
  label: string;
  onClick: () => void;
  /** Solid white button; at most one per toast. */
  primary?: boolean;
}

export interface Toast {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  actions: ToastAction[];
  /** Milliseconds before auto-dismiss; `null` keeps it until dismissed (e.g. approvals). */
  duration: number | null;
  createdAt: number;
}

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  actions?: ToastAction[];
  duration?: number | null;
  /** Re-using an id replaces that toast instead of stacking a duplicate. */
  id?: string;
}

const MAX_TOASTS = 4;

interface ToastState {
  toasts: Toast[];
  push: (input: ToastInput) => string;
  dismiss: (id: string) => void;
}

/**
 * Transient notifications. Kept outside the main store so a burst of task events never
 * re-renders the whole app, and so the main store can raise toasts without import cycles.
 */
export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (input) => {
    const id = input.id ?? `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const next: Toast = {
      id,
      title: input.title,
      description: input.description,
      tone: input.tone ?? 'default',
      actions: input.actions ?? [],
      duration: input.duration === undefined ? 5000 : input.duration,
      createdAt: Date.now(),
    };
    set((s) => {
      const rest = s.toasts.filter((t) => t.id !== id);
      // Drop the oldest auto-dismissing toast first; persistent ones (approvals) stay.
      while (rest.length >= MAX_TOASTS) {
        const victim = rest.findIndex((t) => t.duration !== null);
        rest.splice(victim === -1 ? 0 : victim, 1);
      }
      return { toasts: [...rest, next] };
    });
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (input: ToastInput): string => useToastStore.getState().push(input);
export const dismissToast = (id: string): void => useToastStore.getState().dismiss(id);
