import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

import { cn } from '@/design-system/cn';
import { useToastStore, type Toast } from '@/stores/toastStore';

/** Bottom-right stack of toasts, sitting just above the status bar. */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="fixed right-4 bottom-10 z-[60] flex flex-col items-end gap-2 pointer-events-none"
    >
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} />
      ))}
    </div>
  );
}

function ToastCard({ toast }: { toast: Toast }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const [hovered, setHovered] = useState(false);
  const remaining = useRef(toast.duration);
  const startedAt = useRef(Date.now());

  // Auto-dismiss, paused while hovered so a toast never vanishes under the cursor.
  useEffect(() => {
    if (remaining.current === null || hovered) return;
    startedAt.current = Date.now();
    const timer = window.setTimeout(() => dismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      if (remaining.current !== null) {
        remaining.current = Math.max(800, remaining.current - (Date.now() - startedAt.current));
      }
    };
  }, [dismiss, hovered, toast.id]);

  const dot =
    toast.tone === 'error'
      ? 'bg-[#F87171]'
      : toast.tone === 'success'
        ? 'bg-[#34D399]'
        : toast.tone === 'attention'
          ? 'bg-[#FBBF24]'
          : 'bg-[#8E8E9C]';

  return (
    <div
      role={toast.tone === 'error' || toast.tone === 'attention' ? 'alert' : 'status'}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        'nx-toast-in pointer-events-auto w-[340px] rounded-[12px] border bg-[#131318]/95 backdrop-blur-md',
        'shadow-[0_18px_48px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)]',
        toast.tone === 'error'
          ? 'border-[#F87171]/35'
          : toast.tone === 'attention'
            ? 'border-[#FBBF24]/35'
            : toast.tone === 'success'
              ? 'border-[#34D399]/30'
              : 'border-white/[0.12]',
      )}
    >
      <div className="flex items-start gap-3 px-3.5 pt-3 pb-3">
        <span className={cn('mt-[5px] w-2 h-2 rounded-full shrink-0', dot)} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-[#FAFAFA] leading-snug">{toast.title}</div>
          {toast.description && (
            <div
              className={cn(
                'mt-0.5 text-[12px] leading-relaxed line-clamp-3',
                toast.tone === 'error' ? 'text-[#FCA5A5]' : 'text-[#A3A3A3]',
              )}
            >
              {toast.description}
            </div>
          )}
          {toast.actions.length > 0 && (
            <div className="mt-2.5 flex items-center gap-1.5">
              {toast.actions.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => {
                    a.onClick();
                    dismiss(toast.id);
                  }}
                  className={cn(
                    'h-7 px-2.5 rounded-[6px] text-[12px] font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40',
                    a.primary
                      ? 'bg-white text-black hover:bg-[#E5E5E5]'
                      : 'text-[#D4D4D4] border border-white/[0.12] hover:bg-white/[0.06] hover:text-white',
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => dismiss(toast.id)}
          aria-label="Dismiss notification"
          className="-mr-1 -mt-0.5 w-6 h-6 flex items-center justify-center rounded-[5px] text-[#808080] hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
