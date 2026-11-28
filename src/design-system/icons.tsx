import { useId } from 'react';

import type { AgentProvider } from '@/types/nexus';
import { cn } from '@/design-system/cn';

/**
 * Architectural interlocking NEXUS monogram (matches the desktop app icon).
 */
export function NexusGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {/* Left pillar */}
      <rect x="4" y="4" width="4" height="16" rx="1.25" fill="currentColor" opacity="0.72" />
      {/* Right lower pillar */}
      <rect x="16" y="10.2" width="4" height="9.8" rx="1.25" fill="currentColor" opacity="0.62" />
      {/* Flush interlocking diagonal bridge */}
      <path
        d="M5.25 4H8C8.55 4 9.05 4.28 9.35 4.72L19.75 18.75C20.25 19.42 19.78 20 18.95 20H16C15.45 20 14.95 19.72 14.65 19.28L4.25 5.25C3.75 4.58 4.22 4 5.25 4Z"
        fill="currentColor"
      />
      {/* Cyan focal nexus node */}
      <rect x="16" y="4" width="4" height="4" rx="1.2" fill="#38BDF8" />
    </svg>
  );
}

/**
 * Bespoke Obsidian Precision duotone chrome & toolbar icons (20×20 integer grid).
 * Designed with translucent fill planes + crisp 1.55px strokes so every silhouette
 * reads effortlessly at 16px on dark surfaces and active light pills alike.
 */
export function WorkspaceModeIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <rect
        x="2.2"
        y="3.2"
        width="15.6"
        height="13.6"
        rx="2.8"
        stroke="currentColor"
        strokeWidth="1.55"
      />
      <path
        d="M5 3.9H8.8V16.1H5C3.9 16.1 3 15.2 3 14.1V5.9C3 4.8 3.9 3.9 5 3.9Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <path d="M8.8 3.6V16.4" stroke="currentColor" strokeWidth="1.45" />
      <path
        d="M11.3 8.1L13.5 10L11.3 11.9"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13.9 11.9H15.4"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DagModeIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <path
        d="M7 5.5C10.5 5.5 10 10 12.8 10M7 14.5C10.5 14.5 10 10 12.8 10"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <circle
        cx="4.8"
        cy="5.5"
        r="2.15"
        fill="currentColor"
        fillOpacity="0.24"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle
        cx="4.8"
        cy="14.5"
        r="2.15"
        fill="currentColor"
        fillOpacity="0.24"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle
        cx="15.2"
        cy="10"
        r="2.45"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function PreviewWindowIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <path
        d="M2.6 5.8C2.6 4.4 3.7 3.3 5.1 3.3H14.9C16.3 3.3 17.4 4.4 17.4 5.8V7.3H2.6V5.8Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <rect
        x="2.4"
        y="3.2"
        width="15.2"
        height="13.6"
        rx="2.8"
        stroke="currentColor"
        strokeWidth="1.55"
      />
      <path d="M2.6 7.4H17.4" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="5.2" cy="5.3" r="0.85" fill="currentColor" />
      <circle cx="7.6" cy="5.3" r="0.85" fill="currentColor" fillOpacity="0.6" />
      <path
        d="M8.7 9.9L12.7 12.1L8.7 14.3V9.9Z"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DiffChangesIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      {/* Upper added diff hunk */}
      <rect
        x="2.2"
        y="2.7"
        width="13.2"
        height="6.4"
        rx="2.1"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M5.7 4.4V7.4M4.2 5.9H7.2"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      <path
        d="M9.6 5.9H13"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeOpacity="0.72"
      />
      {/* Lower removed diff hunk (staggered right) */}
      <rect
        x="4.6"
        y="10.9"
        width="13.2"
        height="6.4"
        rx="2.1"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M7.1 14.1H10.1"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M12.3 14.1H15.3"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeOpacity="0.72"
      />
    </svg>
  );
}

export function SplitRightIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <path
        d="M10.2 3.8H14.8C16 3.8 17 4.8 17 6V14C17 15.2 16 16.2 14.8 16.2H10.2V3.8Z"
        fill="currentColor"
        fillOpacity="0.24"
      />
      <rect
        x="2.4"
        y="3.2"
        width="15.2"
        height="13.6"
        rx="2.8"
        stroke="currentColor"
        strokeWidth="1.55"
      />
      <path d="M10 3.5V16.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M13.6 8.3V11.7M11.9 10H15.3"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SplitDownIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <path
        d="M3 10.2H17V14C17 15.2 16 16.2 14.8 16.2H5.2C4 16.2 3 15.2 3 14V10.2Z"
        fill="currentColor"
        fillOpacity="0.24"
      />
      <rect
        x="2.4"
        y="3.2"
        width="15.2"
        height="13.6"
        rx="2.8"
        stroke="currentColor"
        strokeWidth="1.55"
      />
      <path d="M2.7 10H17.3" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 11.7V14.9M8.4 13.3H11.6"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SplitPresetsIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <rect
        x="2.4"
        y="3"
        width="6.4"
        height="14"
        rx="2"
        fill="currentColor"
        fillOpacity="0.24"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="11.2"
        y="3"
        width="6.4"
        height="5.8"
        rx="1.8"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="11.2"
        y="11.2"
        width="6.4"
        height="5.8"
        rx="1.8"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

export function ExplorerTabIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <path
        d="M2.4 5.5C2.4 4.4 3.3 3.5 4.4 3.5H8C8.6 3.5 9.1 3.8 9.5 4.3L10.5 5.5H15.6C16.7 5.5 17.6 6.4 17.6 7.5V14.5C17.6 15.6 16.7 16.5 15.6 16.5H4.4C3.3 16.5 2.4 15.6 2.4 14.5V5.5Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      <path
        d="M2.7 8.4H17.3"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeOpacity="0.65"
      />
    </svg>
  );
}

export function SearchCodeTabIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <circle
        cx="8.8"
        cy="8.8"
        r="5.6"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M6.3 7.3A3.2 3.2 0 0 1 8.6 5.6"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M13 13L17.1 17.1"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function GitChangesTabIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <path
        d="M5.6 6.9V13.1M14.4 8.9C14.4 12.1 11.4 13.1 7.7 14.2"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <circle
        cx="5.6"
        cy="4.8"
        r="2.1"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle
        cx="5.6"
        cy="15.2"
        r="2.1"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle
        cx="14.4"
        cy="6.8"
        r="2.2"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function LivePortsTabIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <circle cx="10" cy="10" r="4.5" fill="currentColor" fillOpacity="0.16" />
      <circle cx="10" cy="10" r="2.1" fill="currentColor" />
      <path
        d="M6.4 6.6A5.1 5.1 0 0 0 6.4 13.4M13.6 6.6A5.1 5.1 0 0 1 13.6 13.4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M4.1 4.4A8.2 8.2 0 0 0 4.1 15.6M15.9 4.4A8.2 8.2 0 0 1 15.9 15.6"
        stroke="currentColor"
        strokeOpacity="0.58"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AgentsTabIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      <path
        d="M10 2.3L16.7 6.15V13.85L10 17.7L3.3 13.85V6.15L10 2.3Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      <path
        d="M10 5.5C10.55 8.15 11.85 9.45 14.5 10C11.85 10.55 10.55 11.85 10 14.5C9.45 11.85 8.15 10.55 5.5 10C8.15 9.45 9.45 8.15 10 5.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function PromptLibraryTabIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
      {/* Stacked back prompt sheet hint */}
      <path
        d="M5.4 5.2V4.4C5.4 3.4 6.2 2.6 7.2 2.6H12.2"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      {/* Main prompt card */}
      <rect
        x="2.5"
        y="5.6"
        width="12.6"
        height="11.6"
        rx="2.6"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.55"
      />
      {/* Prompt chevron + cursor */}
      <path
        d="M5.6 9.6L7.9 11.4L5.6 13.2M9.5 13.2H12.1"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Precision 4-point spark at top-right */}
      <path
        d="M15.8 1.9C16.1 3.3 16.7 3.9 18.1 4.2C16.7 4.5 16.1 5.1 15.8 6.5C15.5 5.1 14.9 4.5 13.5 4.2C14.9 3.9 15.5 3.3 15.8 1.9Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Bespoke brand-faithful geometric icons for each supported coding agent CLI.
 */
export function AgentProviderIcon({
  provider,
  className = 'w-3.5 h-3.5',
  monochrome = false,
}: {
  provider: AgentProvider | string;
  className?: string;
  monochrome?: boolean;
}) {
  const uid = useId().replace(/:/g, '');

  switch (provider) {
    case 'claude_code':
      // Authentic Anthropic Claude organic 12-spoke terracotta starburst
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(className, !monochrome && 'text-[#D97757]')}
          aria-hidden="true"
        >
          <path
            fill="currentColor"
            d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"
          />
        </svg>
      );

    case 'antigravity_cli': {
      // Sculpted Google Antigravity floating arched "A" mark with multi-color spectrum gradient
      const agGrad = `nx-ag-${uid}`;
      const agGlow = `nx-agg-${uid}`;
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          {!monochrome && (
            <defs>
              <linearGradient
                id={agGrad}
                x1="3.5"
                y1="20.5"
                x2="20.5"
                y2="4.5"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#EA4335" />
                <stop offset="28%" stopColor="#FBBC05" />
                <stop offset="56%" stopColor="#34A853" />
                <stop offset="82%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#4285F4" />
              </linearGradient>
              <radialGradient
                id={agGlow}
                cx="50%"
                cy="24%"
                r="65%"
                gradientUnits="objectBoundingBox"
              >
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
              </radialGradient>
            </defs>
          )}
          <path
            d="M12 2.4C10.35 2.4 9.05 3.45 8.1 5.25C6.45 8.45 4.85 13.4 3.05 17.75C2.35 19.45 3.45 21.15 5.15 20.6C7.55 19.85 9.65 15.85 12 15.85C14.35 15.85 16.45 19.85 18.85 20.6C20.55 21.15 21.65 19.45 20.95 17.75C19.15 13.4 17.55 8.45 15.9 5.25C14.95 3.45 13.65 2.4 12 2.4Z"
            fill={monochrome ? 'currentColor' : `url(#${agGrad})`}
          />
          {!monochrome && (
            <path
              d="M12 2.4C10.35 2.4 9.05 3.45 8.1 5.25C6.45 8.45 4.85 13.4 3.05 17.75C2.35 19.45 3.45 21.15 5.15 20.6C7.55 19.85 9.65 15.85 12 15.85C14.35 15.85 16.45 19.85 18.85 20.6C20.55 21.15 21.65 19.45 20.95 17.75C19.15 13.4 17.55 8.45 15.9 5.25C14.95 3.45 13.65 2.4 12 2.4Z"
              fill={`url(#${agGlow})`}
            />
          )}
        </svg>
      );
    }

    case 'codex':
      // Geometric hexagonal precision knot (Codex aesthetic)
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(className, !monochrome && 'text-[#34D399]')}
          aria-hidden="true"
        >
          <path
            d="M12 2.8L19.8 7.3V16.7L12 21.2L4.2 16.7V7.3L12 2.8Z"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 9.6L7.3 12L9.5 14.4M14.5 9.6L16.7 12L14.5 14.4M12.8 8.8L11.2 15.2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'opencode':
      // Minimalist framed split-bracket square (OpenCode aesthetic)
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(className, !monochrome && 'text-[#E4E4EC]')}
          aria-hidden="true"
        >
          <rect
            x="3.5"
            y="3.5"
            width="17"
            height="17"
            rx="4"
            stroke="currentColor"
            strokeWidth="1.85"
          />
          <rect x="8" y="8" width="8" height="8" rx="1.6" stroke="currentColor" strokeWidth="1.75" />
          <path d="M12 8V16" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );

    case 'gemini_cli': {
      // Crisp 4-point Gemini sparkle with blue-violet gradient
      const gemGrad = `nx-gem-${uid}`;
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          {!monochrome && (
            <defs>
              <linearGradient id={gemGrad} x1="2.5" y1="2.5" x2="21.5" y2="21.5" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#60A5FA" />
                <stop offset="55%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
            </defs>
          )}
          <path
            d="M12 2.5C12.8 8.1 15.9 11.2 21.5 12C15.9 12.8 12.8 15.9 12 21.5C11.2 15.9 8.1 12.8 2.5 12C8.1 11.2 11.2 8.1 12 2.5Z"
            fill={monochrome ? 'currentColor' : `url(#${gemGrad})`}
          />
        </svg>
      );
    }

    default:
      // Generic CLI prompt frame
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(className, !monochrome && 'text-[#B4B4C2]')}
          aria-hidden="true"
        >
          <rect
            x="3"
            y="4.5"
            width="18"
            height="15"
            rx="3.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M7.5 9.5L10.5 12L7.5 14.5M12.5 14.5H16.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

/**
 * Semantic developer folder icon with open/closed geometry and subtle domain tinting.
 */
export function FolderTypeIcon({
  name,
  open = false,
  className = 'w-3.5 h-3.5',
}: {
  name: string;
  open?: boolean;
  className?: string;
}) {
  const lower = name.toLowerCase();
  let color = 'text-[#9498A8]';
  if (lower === 'src' || lower === 'app' || lower === 'pages') color = 'text-[#60A5FA]';
  else if (lower === 'crates' || lower === 'src-tauri' || lower === 'rust') color = 'text-[#FB923C]';
  else if (lower === 'components' || lower === 'design-system' || lower === 'ui')
    color = 'text-[#A78BFA]';
  else if (lower === 'features' || lower === 'modules' || lower === 'lib') color = 'text-[#38BDF8]';
  else if (lower === 'stores' || lower === 'state' || lower === 'services') color = 'text-[#2DD4BF]';
  else if (lower.includes('test') || lower === '__tests__') color = 'text-[#34D399]';
  else if (lower === 'migrations' || lower === 'db' || lower === 'persistence')
    color = 'text-[#C084FC]';
  else if (lower === 'public' || lower === 'assets' || lower === 'icons' || lower === 'images')
    color = 'text-[#F472B6]';
  else if (lower === 'docs' || lower === 'scripts') color = 'text-[#FBBF24]';

  if (open) {
    return (
      <svg viewBox="0 0 20 20" fill="none" className={cn(className, color, 'shrink-0')} aria-hidden="true">
        <path
          d="M2.2 5.4C2.2 4.5 2.9 3.8 3.8 3.8H7.7C8.2 3.8 8.7 4 9 4.4L10 5.6H16.2C17.1 5.6 17.8 6.3 17.8 7.2V8.2H4.2C3.3 8.2 2.6 8.8 2.4 9.7L2.2 10.6V5.4Z"
          fill="currentColor"
          fillOpacity="0.28"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M2.2 14.8L3.4 9.4C3.6 8.7 4.2 8.2 4.9 8.2H17.3C18.1 8.2 18.7 9 18.5 9.8L17.3 15.1C17.1 15.8 16.5 16.3 15.8 16.3H3.6C2.7 16.3 2 15.6 2.2 14.8Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 20 20" fill="none" className={cn(className, color, 'shrink-0')} aria-hidden="true">
      <path
        d="M2.2 5.4C2.2 4.5 2.9 3.8 3.8 3.8H7.7C8.2 3.8 8.7 4 9 4.4L10 5.6H16.2C17.1 5.6 17.8 6.3 17.8 7.2V14.7C17.8 15.6 17.1 16.3 16.2 16.3H3.8C2.9 16.3 2.2 15.6 2.2 14.7V5.4Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type BadgeSpec = {
  kind: 'badge';
  text: string;
  color: string;
  bg: string;
};

type GlyphSpec = {
  kind: 'react' | 'rust' | 'json' | 'css' | 'html' | 'md' | 'sql' | 'config' | 'env' | 'shell' | 'git' | 'image' | 'docker' | 'lock' | 'file';
  color: string;
};

function resolveFileIconSpec(filePath: string): BadgeSpec | GlyphSpec {
  const name = (filePath.split('/').pop() ?? filePath).toLowerCase();
  const ext = name.includes('.') ? (name.split('.').pop() ?? '') : '';

  // Special exact filenames
  if (name === 'package.json') return { kind: 'json', color: '#34D399' };
  if (name === 'cargo.toml') return { kind: 'rust', color: '#FB923C' };
  if (name === 'cargo.lock' || name === 'package-lock.json' || name === 'pnpm-lock.yaml' || name === 'yarn.lock') {
    return { kind: 'lock', color: '#94A3B8' };
  }
  if (name === 'dockerfile' || name.startsWith('docker-compose')) {
    return { kind: 'docker', color: '#38BDF8' };
  }
  if (name.startsWith('.env') || name === '.nexus.json') {
    return { kind: 'env', color: '#FBBF24' };
  }
  if (name.startsWith('.git')) {
    return { kind: 'git', color: '#F87171' };
  }
  if (name.startsWith('tsconfig') && ext === 'json') {
    return { kind: 'badge', text: 'TS', color: '#60A5FA', bg: 'rgba(96,165,250,0.14)' };
  }
  if (name.includes('.config.') || name.startsWith('eslint') || name.startsWith('vite.')) {
    return { kind: 'config', color: '#A78BFA' };
  }

  switch (ext) {
    case 'tsx':
      return { kind: 'react', color: '#38BDF8' };
    case 'jsx':
      return { kind: 'react', color: '#FBBF24' };
    case 'ts':
    case 'mts':
    case 'cts':
      return { kind: 'badge', text: 'TS', color: '#60A5FA', bg: 'rgba(96,165,250,0.14)' };
    case 'js':
    case 'mjs':
    case 'cjs':
      return { kind: 'badge', text: 'JS', color: '#FBBF24', bg: 'rgba(251,191,36,0.14)' };
    case 'rs':
      return { kind: 'rust', color: '#FB923C' };
    case 'json':
    case 'jsonc':
      return { kind: 'json', color: '#FBBF24' };
    case 'css':
    case 'scss':
    case 'sass':
    case 'less':
      return { kind: 'css', color: '#38BDF8' };
    case 'html':
    case 'htm':
    case 'xml':
      return { kind: 'html', color: '#FB7185' };
    case 'md':
    case 'mdx':
      return { kind: 'md', color: '#94A3B8' };
    case 'sql':
    case 'db':
    case 'sqlite':
      return { kind: 'sql', color: '#A78BFA' };
    case 'toml':
    case 'yml':
    case 'yaml':
    case 'ini':
    case 'conf':
      return { kind: 'config', color: '#C084FC' };
    case 'sh':
    case 'bash':
    case 'zsh':
    case 'ps1':
    case 'bat':
    case 'cmd':
      return { kind: 'shell', color: '#34D399' };
    case 'py':
      return { kind: 'badge', text: 'PY', color: '#60A5FA', bg: 'rgba(96,165,250,0.14)' };
    case 'go':
      return { kind: 'badge', text: 'GO', color: '#22D3EE', bg: 'rgba(34,211,238,0.14)' };
    case 'c':
    case 'h':
    case 'cpp':
    case 'hpp':
      return { kind: 'badge', text: 'C+', color: '#60A5FA', bg: 'rgba(96,165,250,0.14)' };
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
    case 'gif':
    case 'svg':
    case 'ico':
      return { kind: 'image', color: '#F472B6' };
    default:
      return { kind: 'file', color: '#8E8E9C' };
  }
}

/**
 * Crisp color-coded developer file icon for Explorer, Quick Open, Tabs, Editor & Diffs.
 */
export function FileTypeIcon({
  path,
  className = 'w-3.5 h-3.5',
}: {
  path: string;
  className?: string;
}) {
  const spec = resolveFileIconSpec(path);

  if (spec.kind === 'badge') {
    return (
      <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
        <rect
          x="2"
          y="2.5"
          width="16"
          height="15"
          rx="3.5"
          fill={spec.bg}
          stroke={spec.color}
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <text
          x="10"
          y="13.2"
          textAnchor="middle"
          fill={spec.color}
          fontSize="7.4"
          fontWeight="700"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
        >
          {spec.text}
        </text>
      </svg>
    );
  }

  switch (spec.kind) {
    case 'react':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <circle cx="10" cy="10" r="1.7" fill={spec.color} />
          <ellipse cx="10" cy="10" rx="7.6" ry="3.1" stroke={spec.color} strokeWidth="1.35" />
          <ellipse
            cx="10"
            cy="10"
            rx="7.6"
            ry="3.1"
            transform="rotate(60 10 10)"
            stroke={spec.color}
            strokeWidth="1.35"
          />
          <ellipse
            cx="10"
            cy="10"
            rx="7.6"
            ry="3.1"
            transform="rotate(120 10 10)"
            stroke={spec.color}
            strokeWidth="1.35"
          />
        </svg>
      );

    case 'rust':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <circle cx="10" cy="10" r="5.5" stroke={spec.color} strokeWidth="1.5" />
          <circle cx="10" cy="10" r="2.1" fill={spec.color} />
          <path
            d="M10 2.3V4.3M10 15.7V17.7M2.3 10H4.3M15.7 10H17.7M4.6 4.6L6 6M14 14L15.4 15.4M15.4 4.6L14 6M6 14L4.6 15.4"
            stroke={spec.color}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'json':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <path
            d="M7.2 4.2C5.9 4.2 5.4 4.9 5.4 6V8.2C5.4 9.1 4.8 9.8 3.8 10C4.8 10.2 5.4 10.9 5.4 11.8V14C5.4 15.1 5.9 15.8 7.2 15.8"
            stroke={spec.color}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M12.8 4.2C14.1 4.2 14.6 4.9 14.6 6V8.2C14.6 9.1 15.2 9.8 16.2 10C15.2 10.2 14.6 10.9 14.6 11.8V14C14.6 15.1 14.1 15.8 12.8 15.8"
            stroke={spec.color}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="10" cy="10" r="1.2" fill={spec.color} />
        </svg>
      );

    case 'css':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <path
            d="M7.8 4L6.2 16M13.8 4L12.2 16M4 7.7H16.2M3.8 12.3H16"
            stroke={spec.color}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'html':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <path
            d="M6.8 6.2L3.2 10L6.8 13.8M13.2 6.2L16.8 10L13.2 13.8M11.2 4.8L8.8 15.2"
            stroke={spec.color}
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'md':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <rect
            x="2.2"
            y="4"
            width="15.6"
            height="12"
            rx="2.6"
            stroke={spec.color}
            strokeWidth="1.4"
          />
          <path
            d="M5.4 12.8V7.4L7.7 10.2L10 7.4V12.8M14 7.4V12.6M12.3 10.9L14 12.6L15.7 10.9"
            stroke={spec.color}
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'sql':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <ellipse cx="10" cy="5.5" rx="6" ry="2.3" stroke={spec.color} strokeWidth="1.45" />
          <path
            d="M4 5.5V14.5C4 15.8 6.7 16.8 10 16.8C13.3 16.8 16 15.8 16 14.5V5.5M4 10C4 11.3 6.7 12.3 10 12.3C13.3 12.3 16 11.3 16 10"
            stroke={spec.color}
            strokeWidth="1.45"
          />
        </svg>
      );

    case 'config':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <path
            d="M3.5 6.2H16.5M3.5 10H16.5M3.5 13.8H16.5"
            stroke={spec.color}
            strokeOpacity="0.45"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="7.5" cy="6.2" r="1.9" fill="#0E0E12" stroke={spec.color} strokeWidth="1.5" />
          <circle cx="13" cy="10" r="1.9" fill="#0E0E12" stroke={spec.color} strokeWidth="1.5" />
          <circle cx="8.5" cy="13.8" r="1.9" fill="#0E0E12" stroke={spec.color} strokeWidth="1.5" />
        </svg>
      );

    case 'env':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <path
            d="M10 2.6L16.2 5V9.6C16.2 13.5 13.6 16.3 10 17.5C6.4 16.3 3.8 13.5 3.8 9.6V5L10 2.6Z"
            fill={spec.color}
            fillOpacity="0.16"
            stroke={spec.color}
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="9.5" r="1.6" fill={spec.color} />
          <path d="M10 11V13.2" stroke={spec.color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'shell':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <rect x="2.5" y="3.8" width="15" height="12.4" rx="2.8" stroke={spec.color} strokeWidth="1.4" />
          <path
            d="M6.2 8L8.8 10.2L6.2 12.4M10.5 12.4H13.8"
            stroke={spec.color}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'git':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <circle cx="6.2" cy="5.2" r="2" stroke={spec.color} strokeWidth="1.5" />
          <circle cx="6.2" cy="14.8" r="2" stroke={spec.color} strokeWidth="1.5" />
          <circle cx="14" cy="7.5" r="2" stroke={spec.color} strokeWidth="1.5" />
          <path
            d="M6.2 7.2V12.8M14 9.5C14 12.2 11.4 13.2 8.2 14"
            stroke={spec.color}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'image':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <rect x="2.8" y="3.5" width="14.4" height="13" rx="2.5" stroke={spec.color} strokeWidth="1.4" />
          <circle cx="7.2" cy="7.6" r="1.4" fill={spec.color} />
          <path
            d="M3.4 14.5L7.6 10.5L10.7 13.2L13.2 10.8L16.6 14.5"
            stroke={spec.color}
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'docker':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <rect x="3.2" y="9" width="3.5" height="3.2" rx="0.6" stroke={spec.color} strokeWidth="1.35" />
          <rect x="8.2" y="9" width="3.5" height="3.2" rx="0.6" stroke={spec.color} strokeWidth="1.35" />
          <rect x="13.2" y="9" width="3.5" height="3.2" rx="0.6" stroke={spec.color} strokeWidth="1.35" />
          <rect x="8.2" y="4.5" width="3.5" height="3.2" rx="0.6" stroke={spec.color} strokeWidth="1.35" />
          <path d="M2.8 14.5H17.2" stroke={spec.color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'lock':
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <rect x="4.5" y="9" width="11" height="7.8" rx="2.2" stroke={spec.color} strokeWidth="1.45" />
          <path
            d="M7 9V6.8C7 5.1 8.3 3.8 10 3.8C11.7 3.8 13 5.1 13 6.8V9"
            stroke={spec.color}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 20 20" fill="none" className={cn(className, 'shrink-0')} aria-hidden="true">
          <path
            d="M5 3.2H11.6L15.4 7V15.6C15.4 16.3 14.8 16.8 14.1 16.8H5.9C5.2 16.8 4.6 16.3 4.6 15.6V4.4C4.6 3.7 4.7 3.2 5 3.2Z"
            stroke={spec.color}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M11.4 3.4V7.2H15.2" stroke={spec.color} strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
  }
}
