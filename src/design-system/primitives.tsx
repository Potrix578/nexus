import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Select from '@radix-ui/react-select';
import * as Switch from '@radix-ui/react-switch';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AlertCircle, Check, ChevronDown, Minus, Plus, X } from 'lucide-react';

import { cn } from '@/design-system/cn';
import { NexusGlyph } from '@/design-system/icons';
import type {
  MissionStatus,
  SessionRuntimeState,
  TaskPriority,
  TaskState,
  WorktreeStatus,
} from '@/types/nexus';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'violet' | 'secondary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'sm', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-gradient-to-b from-[#FFFFFF] to-[#EAEAEF] text-[#060608] border border-white/95 hover:from-[#FFFFFF] hover:to-[#F7F7FA] shadow-[0_1px_6px_rgba(0,0,0,0.35),inset_0_1px_0_#FFFFFF] font-semibold',
      violet:
        'bg-[#1D1D26] text-[#F4F4F6] border border-white/[0.18] hover:bg-[#262632] hover:border-white/[0.28] shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]',
      secondary:
        'bg-[#16161D] text-[#F4F4F6] border border-white/[0.12] hover:bg-[#1F1F28] hover:border-white/[0.22] shadow-[0_1px_2px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.065)]',
      ghost:
        'bg-transparent text-[#A4A4B2] border border-transparent hover:bg-white/[0.08] hover:text-[#FFFFFF]',
      danger:
        'bg-[#F87171]/[0.11] text-[#FCA5A5] border border-[#F87171]/32 hover:bg-[#F87171]/[0.2] hover:border-[#F87171]/55 shadow-[inset_0_1px_0_rgba(248,113,113,0.12)]',
    };
    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      xs: 'h-6.5 px-2.5 text-[11px] gap-1 rounded-[6px]',
      sm: 'h-8 px-3 text-[12px] gap-1.5 rounded-[7px]',
      md: 'h-9 px-3.5 text-[12.5px] gap-1.5 rounded-[8px]',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center font-medium tracking-[-0.01em] transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0E0E12] disabled:opacity-35 disabled:pointer-events-none cursor-pointer select-none whitespace-nowrap touch-manipulation',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return <Tooltip.Provider delayDuration={260}>{children}</Tooltip.Provider>;
}

export function Tip({
  label,
  shortcut,
  side = 'bottom',
  children,
}: {
  label: string;
  shortcut?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  children: React.ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={7}
          className="z-50 px-2.5 py-1 rounded-[7px] bg-[#16161D]/95 backdrop-blur-md border border-white/[0.15] text-[11.5px] text-[#F4F4F6] shadow-[0_12px_32px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] flex items-center gap-2 select-none"
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="nx-kbd text-[10.5px] px-1.5 py-[1px] rounded-[5px] text-[#D4D4DC]">
              {shortcut}
            </kbd>
          )}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose';
  className?: string;
}) {
  const tones = {
    neutral: 'bg-white/[0.055] text-[#B4B4C2] border-white/[0.11]',
    cyan: 'bg-[#38BDF8]/[0.12] text-[#BAE6FD] border-[#38BDF8]/30',
    violet: 'bg-[#A78BFA]/[0.12] text-[#DDD6FE] border-[#A78BFA]/30',
    emerald: 'bg-[#34D399]/[0.11] text-[#A7F3D0] border-[#34D399]/30',
    amber: 'bg-[#FBBF24]/[0.11] text-[#FDE68A] border-[#FBBF24]/30',
    rose: 'bg-[#F87171]/[0.12] text-[#FCA5A5] border-[#F87171]/32',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-[3px] text-[11px] font-medium border rounded-full leading-none tracking-[0.005em] whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const TASK_STATE_META: Record<
  TaskState,
  { label: string; tone: 'neutral' | 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose'; dot: string }
> = {
  pending: { label: 'Pending', tone: 'neutral', dot: 'bg-[#6E6E7C]' },
  ready: { label: 'Ready', tone: 'violet', dot: 'bg-[#A78BFA]' },
  running: {
    label: 'Running',
    tone: 'cyan',
    dot: 'bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.85)] animate-pulse',
  },
  waiting_approval: { label: 'Approval', tone: 'amber', dot: 'bg-[#FBBF24]' },
  succeeded: { label: 'Done', tone: 'emerald', dot: 'bg-[#34D399]' },
  failed: { label: 'Failed', tone: 'rose', dot: 'bg-[#F87171]' },
  cancelled: { label: 'Cancelled', tone: 'neutral', dot: 'bg-[#5E5E6B]' },
  blocked: { label: 'Blocked', tone: 'neutral', dot: 'border border-[#8E8E9E]' },
};

export function TaskStateBadge({ state }: { state: TaskState }) {
  const m = TASK_STATE_META[state];
  return (
    <Badge tone={m.tone}>
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', m.dot)} aria-hidden="true" />
      {m.label}
    </Badge>
  );
}

export function MissionStatusBadge({ status }: { status: MissionStatus }) {
  const map: Record<
    MissionStatus,
    { label: string; tone: 'neutral' | 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose' }
  > = {
    draft: { label: 'Draft', tone: 'neutral' },
    running: { label: 'Running', tone: 'cyan' },
    paused: { label: 'Paused', tone: 'amber' },
    completed: { label: 'Completed', tone: 'emerald' },
    failed: { label: 'Failed', tone: 'rose' },
    cancelled: { label: 'Cancelled', tone: 'neutral' },
    interrupted: { label: 'Interrupted', tone: 'amber' },
  };
  const m = map[status];
  return (
    <Badge tone={m.tone}>
      {status === 'running' && (
        <span
          className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.9)] animate-pulse"
          aria-hidden="true"
        />
      )}
      {m.label}
    </Badge>
  );
}

export function SessionStateBadge({ state }: { state: SessionRuntimeState }) {
  const map: Record<
    SessionRuntimeState,
    'neutral' | 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose'
  > = {
    starting: 'violet',
    running: 'cyan',
    waiting_approval: 'amber',
    idle: 'neutral',
    completed: 'emerald',
    failed: 'rose',
    cancelled: 'neutral',
    interrupted: 'amber',
  };
  return (
    <Badge tone={map[state]}>
      {state === 'running' && (
        <span
          className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] shadow-[0_0_6px_rgba(56,189,248,0.85)] animate-pulse"
          aria-hidden="true"
        />
      )}
      {state.replace('_', ' ')}
    </Badge>
  );
}

export function WorktreeStatusBadge({ status }: { status: WorktreeStatus }) {
  const map: Record<WorktreeStatus, 'neutral' | 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose'> =
    {
      active: 'emerald',
      dirty: 'amber',
      conflicted: 'rose',
      cleaned: 'neutral',
      orphaned: 'amber',
    };
  return <Badge tone={map[status]}>{status}</Badge>;
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const map: Record<TaskPriority, { tone: 'neutral' | 'amber' | 'rose'; dot: string }> = {
    low: { tone: 'neutral', dot: 'bg-[#5E5E6B]' },
    normal: { tone: 'neutral', dot: 'bg-[#8E8E9E]' },
    high: { tone: 'amber', dot: 'bg-[#FBBF24]' },
    critical: { tone: 'rose', dot: 'bg-[#F87171]' },
  };
  return (
    <Badge tone={map[priority].tone} className="capitalize text-[11px]">
      <span className={cn('w-1.5 h-1.5 rounded-full', map[priority].dot)} aria-hidden="true" />
      {priority}
    </Badge>
  );
}

export function SegmentedTabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T;
  onChange: (next: T) => void;
  items: Array<{ value: T; label: string; count?: number }>;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex items-center p-0.5 rounded-[8px] bg-[#0A0A0D] border border-white/[0.09]',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              'h-7 px-3 rounded-[6px] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
              active
                ? 'bg-[#1D1D24] text-[#FFFFFF] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'text-[#8E8E9C] hover:text-[#E4E4EA]',
            )}
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  'font-mono text-[11px] tabular-nums',
                  active ? 'text-[#B8B8C6]' : 'text-[#8A8A98]',
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full h-9 px-3 bg-[#09090D] border border-white/[0.12] rounded-[8px] text-[12.5px] text-[#F4F4F6] placeholder:text-[#747484] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] hover:border-white/[0.22] focus:outline-none focus:border-[#38BDF8]/65 focus:ring-2 focus:ring-[#38BDF8]/[0.16] transition-[border-color,box-shadow] duration-150 disabled:opacity-45',
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full p-3 bg-[#09090D] border border-white/[0.12] rounded-[8px] text-[12.5px] text-[#F4F4F6] placeholder:text-[#747484] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] hover:border-white/[0.22] focus:outline-none focus:border-[#38BDF8]/65 focus:ring-2 focus:ring-[#38BDF8]/[0.16] transition-[border-color,box-shadow] duration-150 resize-y disabled:opacity-45',
        className,
      )}
      {...props}
    />
  );
}

const EMPTY_SENTINEL = '__nexus_empty__';

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

export function NexusSelect({
  value,
  onValueChange,
  options,
  placeholder = 'Select…',
  disabled = false,
  className,
  ariaLabel,
}: {
  value: string;
  onValueChange: (val: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const normalized = value === '' ? EMPTY_SENTINEL : value;
  return (
    <Select.Root
      value={normalized}
      onValueChange={(v) => onValueChange(v === EMPTY_SENTINEL ? '' : v)}
      disabled={disabled}
    >
      <Select.Trigger
        aria-label={ariaLabel}
        className={cn(
          'w-full h-8.5 px-3 bg-[#0A0A0D] border border-white/[0.11] hover:border-white/[0.2] rounded-[8px] text-[12.5px] text-[#F4F4F6] flex items-center justify-between gap-2 focus:outline-none focus:border-white/60 focus:ring-2 focus:ring-white/[0.12] transition-[border-color,box-shadow] duration-150 disabled:opacity-45 cursor-pointer',
          className,
        )}
      >
        <span className="truncate">
          <Select.Value placeholder={placeholder} />
        </span>
        <Select.Icon>
          <ChevronDown className="w-3.5 h-3.5 text-[#8A8A98] shrink-0" aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={5}
          className="z-[60] min-w-[var(--radix-select-trigger-width)] max-h-64 overflow-hidden rounded-[10px] bg-[#131318] border border-white/[0.14] shadow-[0_18px_46px_rgba(0,0,0,0.85)] p-1 overscroll-contain"
        >
          <Select.Viewport className="space-y-0.5">
            {options.map((opt) => {
              const itemVal = opt.value === '' ? EMPTY_SENTINEL : opt.value;
              return (
                <Select.Item
                  key={itemVal}
                  value={itemVal}
                  className="relative flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] text-[12px] text-[#B8B8C6] outline-none cursor-pointer data-[highlighted]:bg-white/[0.09] data-[highlighted]:text-[#FFFFFF] data-[state=checked]:text-[#FFFFFF]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Select.ItemText>{opt.label}</Select.ItemText>
                    {opt.hint && (
                      <span className="font-mono text-[11px] text-[#7F7F8E] truncate">
                        {opt.hint}
                      </span>
                    )}
                  </div>
                  <Select.ItemIndicator>
                    <Check className="w-3 h-3 text-white shrink-0" aria-hidden="true" />
                  </Select.ItemIndicator>
                </Select.Item>
              );
            })}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

export function SelectInput({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full h-8.5 px-2.5 bg-[#0A0A0D] border border-white/[0.11] rounded-[8px] text-[12.5px] text-[#F4F4F6] focus:outline-none focus:border-white/60 focus:ring-2 focus:ring-white/[0.12] transition-colors cursor-pointer',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function ToggleSwitch({
  checked,
  onCheckedChange,
  disabled = false,
  ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={ariaLabel}
      className="w-9.5 h-5.5 rounded-full bg-[#1C1C23] border border-white/[0.15] data-[state=checked]:bg-[#F4F4F6] data-[state=checked]:border-[#FFFFFF] transition-colors duration-150 cursor-pointer relative shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0E0E12]"
    >
      <Switch.Thumb className="block w-3.5 h-3.5 rounded-full bg-[#8E8E9C] data-[state=checked]:bg-[#060608] transition-transform duration-150 translate-x-[3px] data-[state=checked]:translate-x-[19px]" />
    </Switch.Root>
  );
}

export function NumberStepper({
  value,
  min = 1,
  max = 16,
  onChange,
  suffix,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
  suffix?: string;
}) {
  return (
    <div className="inline-flex items-center h-8 bg-[#0A0A0D] border border-white/[0.11] rounded-[8px] overflow-hidden">
      <button
        type="button"
        aria-label="Decrease value"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className="w-7.5 h-full flex items-center justify-center text-[#9494A3] hover:text-[#FFFFFF] hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
      >
        <Minus className="w-3 h-3" aria-hidden="true" />
      </button>
      <span className="px-2.5 font-mono text-[11.5px] text-[#F4F4F6] tabular-nums select-none">
        {value}
        {suffix ? <span className="text-[#7F7F8E] ml-1">{suffix}</span> : null}
      </span>
      <button
        type="button"
        aria-label="Increase value"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="w-7.5 h-full flex items-center justify-center text-[#9494A3] hover:text-[#FFFFFF] hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer transition-colors focus-visible:outline-none focus-visible:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
      >
        <Plus className="w-3 h-3" aria-hidden="true" />
      </button>
    </div>
  );
}

const LABELABLE = 'input:not([type=hidden]), select, textarea, button, [role=combobox]';

/**
 * Field label. Every form in the app renders `<FieldLabel/>` immediately followed by its control,
 * but the `<label>` was never linked to it, so screen readers announced bare "edit text" fields
 * and clicking the label did nothing. Unless `htmlFor` is given, the label now links itself to the
 * first labelable control in the element that follows it (assigning an id when needed).
 */
export function FieldLabel({
  children,
  hint,
  htmlFor,
}: {
  children: React.ReactNode;
  hint?: string;
  htmlFor?: string;
}) {
  const labelRef = React.useRef<HTMLLabelElement>(null);
  const autoId = React.useId();

  React.useLayoutEffect(() => {
    const label = labelRef.current;
    if (!label || htmlFor) return;
    const next = label.parentElement?.nextElementSibling;
    if (!next) return;
    const controls = next.matches(LABELABLE) ? [next] : [...next.querySelectorAll(LABELABLE)];
    if (controls.length === 0) return;
    const baseId = autoId.replace(/:/g, '');
    if (controls.length === 1) {
      const control = controls[0]!;
      if (!control.id) control.id = `field-${baseId}`;
      label.htmlFor = control.id;
      return;
    }
    // Several controls (a group of choices): name the group, never the first item, otherwise
    // that item would be announced by the group's label instead of its own.
    if (!label.id) label.id = `label-${baseId}`;
    if (!next.getAttribute('role')) next.setAttribute('role', 'group');
    if (!next.hasAttribute('aria-labelledby') && !next.hasAttribute('aria-label')) {
      next.setAttribute('aria-labelledby', label.id);
    }
  });

  return (
    <div className="flex items-center justify-between gap-2 mb-1.5">
      <label ref={labelRef} htmlFor={htmlFor} className="text-[12px] font-medium text-[#B4B4C2]">
        {children}
      </label>
      {hint && <span className="text-[11px] text-[#7F7F8E]">{hint}</span>}
    </div>
  );
}

export function ModalDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  widthClass = 'max-w-lg',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  widthClass?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[4px] nx-overlay-in" />
        <Dialog.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[92vw] -translate-x-1/2 -translate-y-1/2 nx-elevated rounded-[14px] focus:outline-none overflow-hidden nx-modal-in',
            widthClass,
          )}
        >
          <div className="flex items-start justify-between px-5 py-4 border-b border-white/[0.08] bg-[#101015]">
            <div className="min-w-0">
              <Dialog.Title className="text-[14.5px] font-semibold tracking-[-0.02em] text-[#F4F4F6]">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="text-[12px] text-[#8E8E9C] mt-0.5 leading-relaxed">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="p-1.5 text-[#8A8A98] hover:text-[#FFFFFF] rounded-[7px] hover:bg-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <div className="p-5 max-h-[78vh] overflow-y-auto overscroll-contain bg-[#131318]">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  detail,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  busy = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <ModalDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
      title={title}
      description={description}
      widthClass="max-w-md"
    >
      <div className="space-y-4">
        {detail && (
          <div className="px-3 py-2 rounded-[8px] bg-[#0A0A0D] border border-white/[0.09] font-mono text-[11.5px] text-[#D4D4DC] break-all">
            {detail}
          </div>
        )}
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            size="sm"
            variant={danger ? 'danger' : 'primary'}
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  extra,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 max-w-md mx-auto">
      <div className="w-11 h-11 rounded-[12px] nx-surface flex items-center justify-center text-[#F4F4F6] mb-4">
        {icon}
      </div>
      <h3 className="text-[16px] font-semibold tracking-[-0.02em] text-[#F4F4F6]">{title}</h3>
      <p className="text-[13px] text-[#9A9AA8] mt-1.5 leading-relaxed">{description}</p>
      {extra && <div className="mt-5 w-full">{extra}</div>}
      {action && <div className="mt-5 flex items-center gap-2.5">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-2 px-3.5 py-2 bg-[#F87171]/[0.1] border border-[#F87171]/32 rounded-[8px] text-[12px] text-[#FCA5A5]"
    >
      <div className="flex items-center gap-2 min-w-0">
        <AlertCircle className="w-3.5 h-3.5 text-[#F87171] shrink-0" aria-hidden="true" />
        <span className="truncate">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="text-[#FCA5A5]/80 hover:text-[#FCA5A5] rounded p-0.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCA5A5]/50"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('nx-skeleton rounded-[6px]', className)} />;
}

export type StatusDotKind = 'live' | 'ready' | 'done' | 'held' | 'error' | 'idle';

export function StatusDot({ kind, className }: { kind: StatusDotKind; className?: string }) {
  const styles: Record<StatusDotKind, string> = {
    live: 'bg-[#38BDF8] shadow-[0_0_7px_rgba(56,189,248,0.85)] animate-pulse',
    ready: 'bg-[#A4A4B2]',
    done: 'bg-[#34D399]',
    held: 'bg-[#FBBF24]',
    error: 'bg-[#F87171]',
    idle: 'bg-[#5A5A68]',
  };
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block w-1.5 h-1.5 rounded-full shrink-0', styles[kind], className)}
    />
  );
}

export function PageHeader({
  title,
  subtitle,
  meta,
  children,
}: {
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-h-14 px-6 py-3 flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#101015] shrink-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F6] truncate">
            {title}
          </h1>
          {meta !== undefined && meta !== null && (
            <Badge tone="neutral" className="font-mono tabular-nums">
              {meta}
            </Badge>
          )}
        </div>
        {subtitle && <p className="text-[12px] text-[#8E8E9C] truncate mt-0.5">{subtitle}</p>}
      </div>
      {children && <div className="flex items-center gap-2 shrink-0">{children}</div>}
    </div>
  );
}

export function StatStrip({
  items,
}: {
  items: Array<{ label: string; value: React.ReactNode; hint?: string }>;
}) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-px bg-white/[0.09] border border-white/[0.11] rounded-[12px] overflow-hidden">
      {items.map((item) => (
        <div key={item.label} className="bg-[#131318] px-5 py-4">
          <div className="text-[11.5px] font-medium text-[#8E8E9C]">{item.label}</div>
          <div className="mt-1.5 text-[24px] leading-none font-semibold tracking-[-0.025em] text-[#F4F4F6] tabular-nums">
            {item.value}
          </div>
          {item.hint && <div className="mt-1 text-[11px] text-[#7F7F8E]">{item.hint}</div>}
        </div>
      ))}
    </div>
  );
}

/**
 * Architectural interlocking NEXUS brand emblem — matches the desktop app icon.
 */
export function NexusMark({ size = 'sm' }: { size?: 'sm' | 'md' | 'lg' }) {
  const box =
    size === 'lg'
      ? 'w-11 h-11 rounded-[12px]'
      : size === 'md'
        ? 'w-9.5 h-9.5 rounded-[10px]'
        : 'w-6.5 h-6.5 rounded-[7px]';
  const svg = size === 'lg' ? 'w-6 h-6' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4';
  return (
    <span
      className={cn(
        box,
        'bg-gradient-to-b from-[#1D2030] to-[#0B0C11] text-[#F8FAFC] border border-white/[0.18] inline-flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_12px_rgba(0,0,0,0.5)]',
      )}
    >
      <NexusGlyph className={svg} />
    </span>
  );
}

/**
 * Subtle cursor-reactive obsidian surface container.
 */
export function SpotlightCard({
  as = 'div',
  className,
  children,
  onClick,
  type,
}: {
  as?: 'div' | 'button';
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
}) {
  const handleMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--nx-mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--nx-my', `${e.clientY - rect.top}px`);
  };

  if (as === 'button') {
    return (
      <button
        type={type ?? 'button'}
        onClick={onClick}
        onMouseMove={handleMove}
        className={cn(
          'nx-spotlight-card text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
          className,
        )}
      >
        <div className="relative z-[1]">{children}</div>
      </button>
    );
  }

  return (
    <div onMouseMove={handleMove} className={cn('nx-spotlight-card', className)}>
      <div className="relative z-[1]">{children}</div>
    </div>
  );
}
