import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Download, Palette, Save, Shield, Type, Upload, Volume2 } from 'lucide-react';

import { cn } from '@/design-system/cn';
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
import { applyDocumentTheme, useNexusStore } from '@/stores/useNexusStore';
import type {
  ApprovalPolicy,
  AppSettings,
  AppTheme,
  ImportBackupReport,
  NexusBackupBundle,
} from '@/types/nexus';

const THEME_OPTIONS: Array<{
  id: AppTheme;
  label: string;
  description: string;
  shell: string;
  surface: string;
  border: string;
  accent: string;
}> = [
  {
    id: 'obsidian',
    label: 'Obsidian',
    description: 'Signature graphite-obsidian monochrome.',
    shell: '#060608',
    surface: '#131318',
    border: 'rgba(255,255,255,0.14)',
    accent: '#F4F4F6',
  },
  {
    id: 'midnight',
    label: 'Midnight',
    description: 'Deep sapphire-slate surfaces with cool borders.',
    shell: '#050811',
    surface: '#121A2E',
    border: 'rgba(148,185,255,0.22)',
    accent: '#7DD3FC',
  },
  {
    id: 'high_contrast',
    label: 'High Contrast',
    description: 'Pure OLED black with crisp WCAG AAA borders.',
    shell: '#000000',
    surface: '#0C0C10',
    border: 'rgba(255,255,255,0.42)',
    accent: '#FFFFFF',
  },
];

export function SettingsView() {
  const { settings, updateSettings, exportBackup, importBackup, setError } = useNexusStore();
  const [draft, setDraft] = useState<AppSettings | null>(settings);
  const [patternsText, setPatternsText] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [importReport, setImportReport] = useState<ImportBackupReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!settings) return;
    setDraft(settings);
    setPatternsText(settings.custom_redaction_patterns.join('\n'));
  }, [settings]);

  // Live-preview selected theme while editing; revert to persisted theme on unmount if unsaved
  const savedThemeRef = useRef(settings?.theme ?? 'obsidian');
  useEffect(() => {
    savedThemeRef.current = settings?.theme ?? 'obsidian';
  }, [settings?.theme]);

  useEffect(() => {
    if (draft?.theme) {
      applyDocumentTheme(draft.theme);
    }
  }, [draft?.theme]);

  useEffect(() => {
    return () => {
      applyDocumentTheme(savedThemeRef.current);
    };
  }, []);

  const handleExportBackup = async () => {
    setBackupBusy(true);
    try {
      const bundle = await exportBackup();
      if (!bundle) return;
      const dateStr = new Date().toISOString().slice(0, 10);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nexus-backup-${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as NexusBackupBundle;
      if (!parsed || typeof parsed !== 'object' || !parsed.settings) {
        setError('Invalid NEXUS backup JSON file: missing settings payload.');
        return;
      }
      const report = await importBackup(parsed);
      if (report) setImportReport(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse backup JSON file.');
    } finally {
      setBackupBusy(false);
    }
  };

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
              <Palette className="w-4 h-4 text-[#F4F4F6]" aria-hidden="true" />
              <h2 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                Appearance & Typography
              </h2>
            </div>

            <div>
              <FieldLabel hint="Previews live · Ctrl+S to persist">Color theme</FieldLabel>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-1.5">
                {THEME_OPTIONS.map((t) => {
                  const active = (draft.theme ?? 'obsidian') === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, theme: t.id })}
                      aria-pressed={active}
                      className={cn(
                        'p-3 rounded-[10px] border text-left cursor-pointer transition-[border-color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                        active
                          ? 'bg-white/[0.08] border-white/[0.38]'
                          : 'bg-[#0A0A0D]/70 border-white/[0.09] hover:border-white/[0.2]',
                      )}
                    >
                      <div
                        className="h-9 rounded-[6px] p-1.5 flex items-center gap-1.5 mb-2.5 border"
                        style={{ backgroundColor: t.shell, borderColor: t.border }}
                      >
                        <div
                          className="w-3.5 h-full rounded-[3px]"
                          style={{ backgroundColor: t.surface, border: `1px solid ${t.border}` }}
                        />
                        <div
                          className="flex-1 h-full rounded-[3px] flex items-center px-1.5"
                          style={{ backgroundColor: t.surface, border: `1px solid ${t.border}` }}
                        >
                          <div
                            className="h-1.5 w-8 rounded-full"
                            style={{ backgroundColor: t.accent, opacity: 0.85 }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[12.5px] font-semibold text-[#F4F4F6]">
                          {t.label}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />}
                      </div>
                      <p className="text-[11px] text-[#8E8E9C] mt-0.5 leading-snug">
                        {t.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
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

          <section className="p-5 rounded-[12px] nx-surface space-y-3.5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="flex items-center gap-2">
                  <Type className="w-4 h-4 text-[#F4F4F6]" aria-hidden="true" />
                  <h2 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                    Backup & Portability
                  </h2>
                </div>
                <p className="text-[12px] text-[#8E8E9C] mt-1">
                  Export or restore your local settings, custom agent profiles, and Prompt Library
                  as a single portable JSON bundle.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportFile(e)}
                  className="hidden"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={backupBusy}
                  onClick={() => void handleExportBackup()}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Export JSON
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={backupBusy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Import JSON
                </Button>
              </div>
            </div>
            {importReport && (
              <div className="px-3 py-2 rounded-[8px] bg-[#34D399]/[0.08] border border-[#34D399]/25 text-[12px] text-[#A7F3D0] flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0 text-[#34D399]" aria-hidden="true" />
                <span>
                  Restored settings, {importReport.imported_agents} agent profile
                  {importReport.imported_agents === 1 ? '' : 's'}, and{' '}
                  {importReport.imported_prompts} prompt template
                  {importReport.imported_prompts === 1 ? '' : 's'}.
                </span>
              </div>
            )}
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
                    v0.2.0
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
