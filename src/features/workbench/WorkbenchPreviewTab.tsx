import { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Monitor,
  Radio,
  RefreshCw,
  Smartphone,
  Tablet,
} from 'lucide-react';

import { cn } from '@/design-system/cn';
import { Button, Tip } from '@/design-system/primitives';
import { nexusApi } from '@/services/ipc';
import { useNexusStore } from '@/stores/useNexusStore';

type ViewportMode = 'desktop' | 'tablet' | 'mobile';

function normalizePreviewUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (/^\d{2,5}$/.test(candidate)) {
    candidate = `http://localhost:${candidate}`;
  } else if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(candidate)) {
    const isLocal =
      candidate.startsWith('localhost') ||
      candidate.startsWith('127.0.0.1') ||
      candidate.startsWith('[::1]');
    candidate = `${isLocal ? 'http' : 'https'}://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractLocalPort(rawUrl: string): number | null {
  try {
    const parsed = new URL(rawUrl);
    const isLocal =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]';
    if (!isLocal) return null;
    if (parsed.port) return Number(parsed.port);
    return parsed.protocol === 'https:' ? 443 : 80;
  } catch {
    return null;
  }
}

export function WorkbenchPreviewTab({ initialUrl }: { initialUrl: string }) {
  const listeningPorts = useNexusStore((s) => s.listeningPorts);
  const refreshListeningPorts = useNexusStore((s) => s.refreshListeningPorts);

  const [url, setUrl] = useState(
    () => normalizePreviewUrl(initialUrl) ?? 'http://localhost:5173/',
  );
  const [addressInput, setAddressInput] = useState(
    () => normalizePreviewUrl(initialUrl) ?? 'http://localhost:5173/',
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [invalidUrl, setInvalidUrl] = useState(false);
  const [forceLoad, setForceLoad] = useState(false);
  const [scanning, setScanning] = useState(false);

  const navigate = (raw: string, force = false) => {
    const normalized = normalizePreviewUrl(raw);
    if (!normalized) {
      setInvalidUrl(true);
      return;
    }
    setInvalidUrl(false);
    setUrl(normalized);
    setAddressInput(normalized);
    setForceLoad(force);
    setReloadNonce((n) => n + 1);
  };

  const targetLocalPort = useMemo(() => extractLocalPort(url), [url]);
  const isPortListening =
    targetLocalPort === null || listeningPorts.some((p) => p.port === targetLocalPort);
  const showStandby = !forceLoad && targetLocalPort !== null && !isPortListening;

  // Auto-detect when a local dev server binds the target port while in Standby
  useEffect(() => {
    if (!showStandby) return;
    const timer = setInterval(() => {
      void refreshListeningPorts();
    }, 2500);
    return () => clearInterval(timer);
  }, [refreshListeningPorts, showStandby]);

  const handleScan = async () => {
    setScanning(true);
    await refreshListeningPorts();
    setReloadNonce((n) => n + 1);
    setScanning(false);
  };

  const frameWidthClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full border-x border-white/[0.14] shadow-[0_0_48px_rgba(0,0,0,0.92)]'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full border-x border-white/[0.14] shadow-[0_0_48px_rgba(0,0,0,0.92)]'
        : 'w-full';

  return (
    <div className="h-full flex flex-col bg-[#0E0E12]">
      {/* Browser Address & Viewport Bar */}
      <div className="h-10 px-2.5 flex items-center gap-2 border-b border-white/[0.08] bg-[#101015] shrink-0">
        <Tip label="Reload preview & rescan ports">
          <button
            type="button"
            aria-label="Reload preview and rescan ports"
            onClick={() => void handleScan()}
            className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#9A9AA8] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', scanning && 'animate-spin')} aria-hidden="true" />
          </button>
        </Tip>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigate(addressInput, true);
          }}
          className="flex-1 min-w-0 flex items-center"
        >
          <div
            className={cn(
              'w-full h-7.5 px-2.5 rounded-[8px] bg-[#0A0A0D] border flex items-center gap-2 transition-colors',
              invalidUrl
                ? 'border-[#F87171]/60'
                : 'border-white/[0.11] hover:border-white/[0.2] focus-within:border-white/60',
            )}
          >
            <Globe className="w-3.5 h-3.5 text-[#7F7F8E] shrink-0" aria-hidden="true" />
            <input
              value={addressInput}
              onChange={(e) => {
                setAddressInput(e.target.value);
                if (invalidUrl) setInvalidUrl(false);
              }}
              aria-label="Preview URL"
              placeholder="http://localhost:5173 or port number…"
              spellCheck={false}
              autoComplete="off"
              className="flex-1 bg-transparent font-mono text-[11.5px] text-[#F4F4F6] placeholder:text-[#747484] focus:outline-none min-w-0"
            />
          </div>
        </form>

        {/* Viewport Switcher & External Browser */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Preview viewport size"
            className="hidden sm:flex items-center p-0.5 rounded-[8px] bg-[#0A0A0D] border border-white/[0.1] shrink-0"
          >
            {(
              [
                ['desktop', 'Desktop', <Monitor key="d" className="w-3.5 h-3.5" aria-hidden="true" />],
                ['tablet', 'Tablet (768px)', <Tablet key="t" className="w-3.5 h-3.5" aria-hidden="true" />],
                ['mobile', 'Mobile (390px)', <Smartphone key="m" className="w-3.5 h-3.5" aria-hidden="true" />],
              ] as Array<[ViewportMode, string, React.ReactNode]>
            ).map(([mode, label, icon]) => (
              <Tip key={mode} label={label}>
                <button
                  type="button"
                  aria-label={label}
                  aria-pressed={viewport === mode}
                  onClick={() => setViewport(mode)}
                  className={cn(
                    'w-6.5 h-6 rounded-[6px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                    viewport === mode
                      ? 'bg-[#F4F4F6] text-[#060608]'
                      : 'text-[#8E8E9C] hover:text-[#FFFFFF]',
                  )}
                >
                  {icon}
                </button>
              </Tip>
            ))}
          </div>
          <Tip label="Open in external browser">
            <button
              type="button"
              aria-label="Open URL in external browser"
              onClick={() => void nexusApi.openExternalUrl(url).catch(() => {})}
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#9A9AA8] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </Tip>
        </div>
      </div>

      {/* Quick Detected Local Ports Strip */}
      {listeningPorts.length > 0 && (
        <div className="px-2.5 py-1.5 border-b border-white/[0.075] bg-[#0D0D11] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <span className="text-[11px] text-[#8E8E9C] shrink-0 mr-1">Active ports:</span>
          {listeningPorts.slice(0, 10).map((p) => {
            const active = url.startsWith(p.url);
            return (
              <button
                key={p.port}
                type="button"
                onClick={() => navigate(p.url, true)}
                title={`${p.process_name} (PID ${p.pid})`}
                className={cn(
                  'h-6 px-2.5 rounded-full border font-mono text-[11px] flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45',
                  active
                    ? 'bg-[#F4F4F6] text-[#060608] border-[#FFFFFF] font-semibold'
                    : 'bg-[#14141A] border-white/[0.11] text-[#B4B4C2] hover:text-white hover:border-white/[0.24]',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-1.5 h-1.5 rounded-full',
                    active ? 'bg-[#060608]' : 'bg-[#34D399]',
                  )}
                />
                <span>:{p.port}</span>
                <span className={cn('text-[11px]', active ? 'text-black/65' : 'text-[#8E8E9C]')}>
                  {p.process_name.replace(/\.exe$/i, '')}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Embedded Preview Frame or Dark Standby State */}
      <div className="flex-1 min-h-0 flex justify-center bg-[#09090C] overflow-hidden">
        {showStandby ? (
          <div className="h-full w-full nx-ambient-canvas flex items-center justify-center p-6">
            <div className="nx-surface w-full max-w-[440px] rounded-[12px] p-6 space-y-5 text-center">
              <div className="w-11 h-11 rounded-[12px] bg-[#191920] border border-[#38BDF8]/25 flex items-center justify-center mx-auto text-[#38BDF8]">
                <Radio className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-[17px] font-semibold tracking-[-0.02em] text-[#F4F4F6]">
                  Waiting for server on :{targetLocalPort}
                </h3>
                <p className="text-[11px] font-mono text-[#7DD3FC] mt-1 inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] animate-pulse" aria-hidden="true" />
                  Auto-detecting every 2.5s…
                </p>
                <p className="text-[12.5px] text-[#9A9AA8] mt-1.5 leading-relaxed">
                  Start your dev server in a terminal (for example{' '}
                  <code className="font-mono text-[#E4E4EC]">npm run dev</code>) or pick an active
                  local port below.
                </p>
              </div>

              {listeningPorts.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {listeningPorts.slice(0, 6).map((p) => (
                    <button
                      key={p.port}
                      type="button"
                      onClick={() => navigate(p.url, true)}
                      className="h-7 px-3 rounded-full bg-[#191920] border border-white/[0.13] hover:bg-[#F4F4F6] hover:text-[#060608] font-mono text-[11px] text-[#E4E4EC] inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/45"
                    >
                      localhost:{p.port}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-center gap-2 pt-1">
                <Button size="sm" variant="primary" onClick={() => void handleScan()}>
                  <RefreshCw className={cn('w-3.5 h-3.5', scanning && 'animate-spin')} aria-hidden="true" />
                  Scan ports
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setForceLoad(true)}>
                  Load URL anyway
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <iframe
            key={`${url}#${reloadNonce}`}
            src={url}
            title={`Preview ${url}`}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
            className={cn('h-full bg-[#0E0E12] transition-[width] duration-150', frameWidthClass)}
          />
        )}
      </div>
    </div>
  );
}
