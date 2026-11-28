import { useEffect, useState } from 'react';

export const REPO = 'Potrix578/nexus';
export const REPO_URL = `https://github.com/${REPO}`;

export interface ReleaseInfo {
  version: string;
  fileName: string;
  downloadUrl: string;
  sizeLabel: string;
  /** Null when GitHub doesn't report a digest; never fall back to another release's hash. */
  sha256: string | null;
  notesUrl: string;
}

/** Published v0.2.0 installer; used until (or unless) the GitHub API answers. */
export const FALLBACK_RELEASE: ReleaseInfo = {
  version: '0.2.0',
  fileName: 'NEXUS_0.2.0_x64-setup.exe',
  downloadUrl: `${REPO_URL}/releases/download/v0.2.0/NEXUS_0.2.0_x64-setup.exe`,
  sizeLabel: '7.1 MB',
  sha256: 'c6e38df4ca2310efbf66e1b486d64c32f2ed4f600fcef507ed4fb91d80537f4e',
  notesUrl: `${REPO_URL}/releases/tag/v0.2.0`,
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

const INSTALLER = /_x64-setup\.exe$/i;

/**
 * The newest Windows installer from GitHub Releases, so a new release updates the site without a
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
        const asset = data?.assets.find((a) => INSTALLER.test(a.name));
        if (!data || !asset) return;
        setRelease({
          version: data.tag_name.replace(/^v/, ''),
          fileName: asset.name,
          downloadUrl: asset.browser_download_url,
          sizeLabel: `${(asset.size / 1e6).toFixed(1)} MB`,
          sha256: asset.digest?.startsWith('sha256:')
            ? asset.digest.slice('sha256:'.length)
            : null,
          notesUrl: data.html_url,
        });
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return release;
}

export function isWindowsVisitor(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform ?? navigator.platform ?? '';
  return /win/i.test(platform) || /Windows/i.test(navigator.userAgent);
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
