import { useEffect, useState } from 'react';

export const REPO = 'Potrix578/nexus';
export const REPO_URL = `https://github.com/${REPO}`;

export type Platform = 'windows' | 'mac' | 'linux';

export interface PlatformAsset {
  fileName: string;
  downloadUrl: string;
  sizeLabel: string;
  /** Null when GitHub doesn't report a digest; never fall back to another file's hash. */
  sha256: string | null;
}

export interface ReleaseInfo {
  version: string;
  notesUrl: string;
  assets: Partial<Record<Platform, PlatformAsset>>;
}

export const PLATFORM_LABEL: Record<Platform, string> = {
  windows: 'Windows',
  mac: 'macOS',
  linux: 'Linux',
};

export const PLATFORM_REQUIREMENTS: Record<Platform, string> = {
  windows: 'Windows 10 and 11, 64-bit',
  mac: 'macOS 11 or newer, Apple Silicon and Intel',
  linux: 'x86-64 Linux with WebKitGTK 4.1',
};

/** Published v0.2.0 (Windows only); used until (or unless) the GitHub API answers. */
export const FALLBACK_RELEASE: ReleaseInfo = {
  version: '0.2.0',
  notesUrl: `${REPO_URL}/releases/tag/v0.2.0`,
  assets: {
    windows: {
      fileName: 'NEXUS_0.2.0_x64-setup.exe',
      downloadUrl: `${REPO_URL}/releases/download/v0.2.0/NEXUS_0.2.0_x64-setup.exe`,
      sizeLabel: '7.1 MB',
      sha256: 'c6e38df4ca2310efbf66e1b486d64c32f2ed4f600fcef507ed4fb91d80537f4e',
    },
  },
};

interface GitHubAsset {
  name: string;
  size: number;
  browser_download_url: string;
  digest?: string | null;
}

interface GitHubRelease {
  tag_name: string;
  html_url: string;
  assets: GitHubAsset[];
}

// Installer per platform. Updater-only files (.sig, .tar.gz, latest.json) never match.
const PATTERNS: Record<Platform, RegExp> = {
  windows: /_x64-setup\.exe$/i,
  mac: /\.dmg$/i,
  linux: /\.AppImage$/i,
};

function toAsset(a: GitHubAsset): PlatformAsset {
  return {
    fileName: a.name,
    downloadUrl: a.browser_download_url,
    sizeLabel: `${(a.size / 1e6).toFixed(1)} MB`,
    sha256: a.digest?.startsWith('sha256:') ? a.digest.slice('sha256:'.length) : null,
  };
}

/**
 * The newest installers from GitHub Releases, so a new release updates the site without a
 * rebuild. Rate limits or network errors simply keep the fallback.
 */
export function useLatestRelease(): ReleaseInfo {
  const [release, setRelease] = useState<ReleaseInfo>(FALLBACK_RELEASE);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? (res.json() as Promise<GitHubRelease>) : null))
      .then((data) => {
        if (!data) return;
        const assets: ReleaseInfo['assets'] = {};
        for (const platform of Object.keys(PATTERNS) as Platform[]) {
          const match = data.assets.find((a) => PATTERNS[platform].test(a.name));
          if (match) assets[platform] = toAsset(match);
        }
        if (Object.keys(assets).length === 0) return;
        setRelease({
          version: data.tag_name.replace(/^v/, ''),
          notesUrl: data.html_url,
          assets,
        });
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return release;
}

export function detectPlatform(): Platform {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const hint = `${nav.userAgentData?.platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent}`;
  if (/win/i.test(hint)) return 'windows';
  if (/mac|iphone|ipad/i.test(hint)) return 'mac';
  if (/linux|x11|cros/i.test(hint)) return 'linux';
  return 'windows';
}

export function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}
