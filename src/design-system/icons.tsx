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
 * Bespoke geometric brand icons for each supported coding agent CLI.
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
  switch (provider) {
    case 'claude_code':
      // Radiant precision starburst (Anthropic / Claude aesthetic)
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(className, !monochrome && 'text-[#E8956B]')}
          aria-hidden="true"
        >
          <path
            d="M12 2.5V8.5M12 15.5V21.5M2.5 12H8.5M15.5 12H21.5M5.3 5.3L9.5 9.5M14.5 14.5L18.7 18.7M18.7 5.3L14.5 9.5M9.5 14.5L5.3 18.7"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
        </svg>
      );

    case 'antigravity_cli':
      // Ascending delta / orbital chevron (Antigravity aesthetic)
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(className, !monochrome && 'text-[#7DD3FC]')}
          aria-hidden="true"
        >
          <path
            d="M12 3.2L20 19.4C20.25 19.9 19.75 20.4 19.25 20.15L12 16.4L4.75 20.15C4.25 20.4 3.75 19.9 4 19.4L12 3.2Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="11.5" r="1.75" fill="currentColor" />
        </svg>
      );

    case 'codex':
      // Geometric hexagonal precision knot (Codex aesthetic)
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(className, !monochrome && 'text-[#6EE7B7]')}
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
          className={cn(className, !monochrome && 'text-[#C4B5FD]')}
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

    case 'gemini_cli':
      // Crisp 4-point hyperbola star (Gemini aesthetic)
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(className, !monochrome && 'text-[#60A5FA]')}
          aria-hidden="true"
        >
          <path
            d="M12 2.5C12.8 8.1 15.9 11.2 21.5 12C15.9 12.8 12.8 15.9 12 21.5C11.2 15.9 8.1 12.8 2.5 12C8.1 11.2 11.2 8.1 12 2.5Z"
            fill="currentColor"
          />
        </svg>
      );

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
    return { kind: 'env', color: '#34D399' };
  }
  if (name.startsWith('.git')) {
    return { kind: 'git', color: '#F97316' };
  }
  if (name.startsWith('tsconfig') && ext === 'json') {
    return { kind: 'badge', text: 'TS', color: '#60A5FA', bg: 'rgba(96,165,250,0.16)' };
  }
  if (name.includes('.config.') || name.startsWith('eslint') || name.startsWith('vite.')) {
    return { kind: 'config', color: '#C084FC' };
  }

  switch (ext) {
    case 'tsx':
      return { kind: 'react', color: '#38BDF8' };
    case 'jsx':
      return { kind: 'react', color: '#FBBF24' };
    case 'ts':
    case 'mts':
    case 'cts':
      return { kind: 'badge', text: 'TS', color: '#60A5FA', bg: 'rgba(96,165,250,0.16)' };
    case 'js':
    case 'mjs':
    case 'cjs':
      return { kind: 'badge', text: 'JS', color: '#FACC15', bg: 'rgba(250,204,21,0.15)' };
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
      return { kind: 'shell', color: '#4ADE80' };
    case 'py':
      return { kind: 'badge', text: 'PY', color: '#FBBF24', bg: 'rgba(251,191,36,0.15)' };
    case 'go':
      return { kind: 'badge', text: 'GO', color: '#22D3EE', bg: 'rgba(34,211,238,0.15)' };
    case 'c':
    case 'h':
    case 'cpp':
    case 'hpp':
      return { kind: 'badge', text: 'C+', color: '#60A5FA', bg: 'rgba(96,165,250,0.16)' };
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
