import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Save, Shield, Type, Volume2 } from 'lucide-react';

import {
  Badge,
  Button,
  FieldLabel,
  Input,
  NexusMark,
  NexusSelect,
  NumberStepper,
  PageHeader,
  Skeleton,
  Textarea,
  ToggleSwitch,
} from '@/design-system/primitives';
import { playNotificationSound } from '@/lib/notifications';
import { useNexusStore } from '@/stores/useNexusStore';
import type { ApprovalPolicy, AppSettings } from '@/types/nexus';

export function SettingsView() {
  const { settings, updateSettings } = useNexusStore();
  const [draft, setDraft] = useState<AppSettings | null>(settings);
  const [patternsText, setPatternsText] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setDraft(settings);
    setPatternsText(settings.custom_redaction_patterns.join('\n'));
  }, [settings]);

  const isDirty = useMemo(() => {
    if (!settings || !draft) return false;
    const normalizedPatterns = patternsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    return (
      JSON.stringify({ ...draft, custom_redaction_patterns: normalizedPatterns }) !==
      JSON.stringify(settings)
    );
  }, [draft, patternsText, settings]);

  const handleSave = useCallback(async () => {
    if (!draft) return;
    const custom_redaction_patterns = patternsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    await updateSettings({ ...draft, custom_redaction_patterns });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  }, [draft, patternsText, updateSettings]);

  const saveRef = useRef(handleSave);
  useEffect(() => {
    saveRef.current = handleSave;
  }, [handleSave]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!draft) {
    return (
      <div
        className="h-full flex flex-col bg-[#0E0E12] p-8 max-w-3xl mx-auto w-full gap-5"
        role="status"
        aria-label="Loading settings"
      >
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-40 w-full rounded-[12px]" />
        <Skeleton className="h-32 w-full rounded-[12px]" />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-[#0E0E12]">
      <PageHeader
        title="Settings"
        subtitle="Local-first execution limits, managed worktrees, notifications, and secret redaction."
        meta={isDirty ? 'Unsaved changes' : undefined}
      >
        <Button
          size="sm"
          variant="primary"
          disabled={!isDirty && !savedNotice}
          onClick={() => void handleSave()}
        >
          {savedNotice ? (
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {savedNotice ? 'Saved' : 'Save (Ctrl+S)'}
        </Button>
      </PageHeader>

      <div className="flex-1 overflow-y-auto overscroll-contain nx-ambient-canvas">
        <div className="max-w-3xl mx-auto px-8 py-7 space-y-5">
          <section className="p-5 rounded-[12px] nx-surface space-y-4">
            <h2 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
              Execution & Worktrees
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <FieldLabel>Default mission concurrency</FieldLabel>
                <NumberStepper
                  value={draft.default_max_concurrency}
                  min={1}
                  max={32}
                  suffix="parallel"
                  onChange={(v) => setDraft({ ...draft, default_max_concurrency: v })}
                />
              </div>
              <div>
                <FieldLabel>Default approval policy</FieldLabel>
                <NexusSelect
                  value={draft.default_approval_policy}
                  onValueChange={(v) =>
                    setDraft({ ...draft, default_approval_policy: v as ApprovalPolicy })
                  }
                  options={[
                    { value: 'ask_before_run', label: 'Ask before launch', hint: 'recommended' },
                    { value: 'allow_isolated_worktree', label: 'Auto-allow in isolated worktree' },
                    { value: 'deny', label: 'Deny by default' },
                  ]}
                />
              </div>
            </div>

            <div>
              <FieldLabel hint="Where NEXUS creates isolated Git worktrees">
                Managed worktree root directory
              </FieldLabel>
              <Input
                value={draft.worktree_root_dir}
                onChange={(e) => setDraft({ ...draft, worktree_root_dir: e.target.value })}
                className="font-mono"
              />
            </div>

            <div>
              <FieldLabel hint="Leave blank for system default">
                Default terminal shell override
              </FieldLabel>
              <Input
                value={draft.default_shell ?? ''}
                onChange={(e) =>
                  setDraft({ ...draft, default_shell: e.target.value.trim() || null })
                }
                placeholder="Auto-detect system shell"
                className="font-mono"
              />
            </div>
          </section>

          <section className="p-5 rounded-[12px] nx-surface space-y-4">
            <div className="flex items-center gap-2">
              <Type className="w-4 h-4 text-[#F4F4F6]" aria-hidden="true" />
              <h2 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                Appearance & Typography
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <FieldLabel hint="Applies live to all xterm panes">Terminal font size</FieldLabel>
                <NumberStepper
                  value={draft.terminal_font_size ?? 12}
                  min={10}
                  max={22}
                  suffix="px"
                  onChange={(v) => setDraft({ ...draft, terminal_font_size: v })}
                />
              </div>
              <div>
                <FieldLabel hint="Applies to Monaco editor & diffs">Editor font size</FieldLabel>
                <NumberStepper
                  value={draft.editor_font_size ?? 13}
                  min={10}
                  max={22}
                  suffix="px"
                  onChange={(v) => setDraft({ ...draft, editor_font_size: v })}
                />
              </div>
            </div>
          </section>

          <section className="p-5 rounded-[12px] nx-surface space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#FAFAFA]" />
                <h2 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
                  Notifications & Sound
                </h2>
              </div>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => playNotificationSound('done')}
              >
                <Volume2 className="w-3 h-3" />
                Test chime
              </Button>
            </div>

            <div className="flex items-center justify-between gap-4 py-1">
              <div>
                <div className="text-[12.5px] font-medium text-[#F4F4F6]">
                  Subtle sound chime on completion or approval
                </div>
                <div className="text-[12px] text-[#8E8E9C]">
                  Plays a quiet synthesized tone when an agent finishes, fails, or requests
                  approval.
                </div>
              </div>
              <ToggleSwitch
                ariaLabel="Toggle sound notifications"
                checked={draft.sound_notifications}
                onCheckedChange={(v) => setDraft({ ...draft, sound_notifications: v })}
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] pt-4">
              <div>
                <div className="text-[12.5px] font-medium text-[#F4F4F6]">
                  Desktop notifications when window is unfocused
                </div>
                <div className="text-[12px] text-[#8E8E9C]">
                  Alerts you while working in another app when background worktrees finish.
                </div>
              </div>
              <ToggleSwitch
                ariaLabel="Toggle desktop notifications"
                checked={draft.desktop_notifications}
                onCheckedChange={(v) => setDraft({ ...draft, desktop_notifications: v })}
              />
            </div>
          </section>

          <section className="p-5 rounded-[12px] nx-surface space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#F4F4F6]" aria-hidden="true" />
              <h2 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                Security & Privacy
              </h2>
            </div>

            <div className="flex items-center justify-between gap-4 py-1">
              <div>
                <div className="text-[12.5px] font-medium text-[#F4F4F6]">
                  Redact secrets in logs, events & transcripts
                </div>
                <div className="text-[12px] text-[#8E8E9C]">
                  Scrubs API keys, Bearer tokens, private keys, and credentials before persistence or
                  display.
                </div>
              </div>
              <ToggleSwitch
                ariaLabel="Toggle secret redaction"
                checked={draft.redact_secrets}
                onCheckedChange={(v) => setDraft({ ...draft, redact_secrets: v })}
              />
            </div>

            <div>
              <FieldLabel hint="One Rust regex pattern per line">
                Custom secret redaction patterns
              </FieldLabel>
              <Textarea
                rows={3}
                value={patternsText}
                onChange={(e) => setPatternsText(e.target.value)}
                placeholder="e.g. INTERNAL_TOKEN_[A-Za-z0-9]{16}"
                spellCheck={false}
                className="font-mono text-[12px]"
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] pt-4">
              <div>
                <div className="text-[12.5px] font-medium text-[#F4F4F6]">
                  External telemetry (opt-in only)
                </div>
                <div className="text-[12px] text-[#8E8E9C]">
                  Disabled by default. NEXUS operates strictly local-first.
                </div>
              </div>
              <ToggleSwitch
                ariaLabel="Toggle external telemetry"
                checked={draft.telemetry_enabled}
                onCheckedChange={(v) => setDraft({ ...draft, telemetry_enabled: v })}
              />
            </div>
          </section>

          <section className="p-5 rounded-[12px] nx-surface flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <NexusMark size="md" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                    NEXUS Desktop
                  </span>
                  <Badge tone="neutral" className="font-mono text-[11px]">
                    v0.1.0
                  </Badge>
                </div>
                <p className="text-[11.5px] text-[#8E8E9C] mt-0.5">
                  Local-first Agent Development Environment · Rust + Tauri 2 + SQLite WAL
                </p>
              </div>
            </div>
            <Badge tone="emerald" className="shrink-0">
              Zero API Keys Needed
            </Badge>
          </section>
        </div>
      </div>
    </div>
  );
}
