import { useState } from 'react';

import { Icon } from './Icon';
import {
  PLATFORM_LABEL,
  PLATFORM_REQUIREMENTS,
  REPO_URL,
  detectPlatform,
  type Platform,
  type ReleaseInfo,
} from '../lib/release';

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <button
      type="button"
      className="copy-button"
      aria-label={copied ? 'Copied' : 'Copy SHA-256'}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        } catch {
          setCopied(false);
        }
        setTimeout(() => setCopied(null), 2000);
      }}
    >
      <Icon name={copied ? 'check' : 'copy'} />
      <span aria-live="polite">{copied ? 'Copied' : copied === false ? 'Copy failed' : 'Copy'}</span>
    </button>
  );
}

/** Laid out like an App Store product page: icon, name, Get button, then "Information". */
const INSTALL_NOTE: Record<Platform, string> = {
  windows: 'Your user account, no admin rights needed',
  mac: 'Drag NEXUS into Applications',
  linux: 'AppImage: make it executable and run it',
};

/** Laid out like an App Store product page: icon, name, Get button, then "Information". */
export function Download({ release }: { release: ReleaseInfo }) {
  const visitor = detectPlatform();
  const primary: Platform = release.assets[visitor] ? visitor : 'windows';
  const asset = release.assets[primary];
  const others = (Object.keys(release.assets) as Platform[]).filter((p) => p !== primary);
  const hasMac = Boolean(release.assets.mac);
  const hasLinux = Boolean(release.assets.linux);

  const info: Array<[string, React.ReactNode]> = asset
    ? [
        ['Version', release.version],
        ['Size', asset.sizeLabel],
        ['Compatibility', PLATFORM_REQUIREMENTS[primary]],
        ['Installs', INSTALL_NOTE[primary]],
        ['File', <code key="f">{asset.fileName}</code>],
      ]
    : [['Version', release.version]];

  return (
    <section className="section download" id="download" aria-labelledby="download-title">
      <div className="container">
        <div className="store-card">
          <div className="store-head">
            <img className="store-icon" src="assets/nexus-icon.svg" alt="" width={112} height={112} />
            <div className="store-meta">
              <h2 className="title-1" id="download-title">
                NEXUS
              </h2>
              <p className="store-subtitle">Run every coding agent at once</p>
              <div className="store-actions">
                {asset && (
                  <a className="button button-primary button-large" href={asset.downloadUrl}>
                    <Icon name="download" />
                    Download for {PLATFORM_LABEL[primary]}
                  </a>
                )}
                <span className="store-free">Free</span>
              </div>
              {others.length > 0 && (
                <p className="store-others">
                  Also for{' '}
                  {others.map((p, i) => (
                    <span key={p}>
                      {i > 0 && (i === others.length - 1 ? ' and ' : ', ')}
                      <a href={release.assets[p]!.downloadUrl}>{PLATFORM_LABEL[p]}</a>
                    </span>
                  ))}
                </p>
              )}
            </div>
          </div>

          <h3 className="group-title">Information</h3>
          <dl className="list-group info-list">
            {info.map(([k, v]) => (
              <div key={k} className="list-row">
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            {asset && (
              <div className="list-row list-row-wrap">
                <dt>SHA-256</dt>
                <dd className="checksum">
                  {asset.sha256 ? (
                    <>
                      <code>{asset.sha256}</code>
                      <CopyButton text={asset.sha256} />
                    </>
                  ) : (
                    <a href={release.notesUrl} rel="noopener">
                      Listed on the release page
                    </a>
                  )}
                </dd>
              </div>
            )}
          </dl>
          <p className="store-links">
            <a href={release.notesUrl} rel="noopener">
              Release notes
            </a>
            <a href={`${REPO_URL}/releases`} rel="noopener">
              All releases
            </a>
          </p>
        </div>

        <div className="note-cards">
          <div className="card">
            <h3 className="title-3">Before you start</h3>
            <ul className="bullets">
              <li>
                <strong>Git 2.38 or newer.</strong> NEXUS uses Git worktrees for every agent.
              </li>
              <li>
                <strong>An agent CLI</strong>, installed and signed in, such as Claude Code or Codex.
              </li>
              <li>
                <strong>Windows only: Microsoft Edge WebView2.</strong> Built into Windows 11; on
                Windows 10 the installer fetches it if it’s missing.
              </li>
            </ul>
          </div>
          <div className="card">
            <h3 className="title-3">If your system shows a warning</h3>
            <p>
              The installers aren’t code-signed yet. On Windows, SmartScreen may say it “protected
              your PC”: select <em>More info</em>, then <em>Run anyway</em>.
              {hasMac && (
                <>
                  {' '}
                  On macOS, right-click NEXUS in Applications and choose <em>Open</em> the first
                  time.
                </>
              )}{' '}
              To check a download, compare its checksum:
            </p>
            <pre className="code">
              <code>
                {primary === 'windows'
                  ? `Get-FileHash .\\${asset?.fileName ?? 'NEXUS_x64-setup.exe'} -Algorithm SHA256`
                  : `shasum -a 256 ${asset?.fileName ?? 'NEXUS.dmg'}`}
              </code>
            </pre>
          </div>
          <div className="card">
            <h3 className="title-3" id="source">
              {hasMac && hasLinux ? 'Build it yourself' : 'On other systems'}
            </h3>
            <p>
              {hasMac && hasLinux
                ? 'Prefer building from source? With Rust, Node.js 20 and Git:'
                : 'Where there’s no installer yet, you can build NEXUS with Rust, Node.js 20 and Git:'}
            </p>
            <pre className="code">
              <code>{`git clone ${REPO_URL}.git
cd nexus
npm install
npm run tauri:build`}</code>
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}

const FAQ = [
  {
    q: 'Is NEXUS free?',
    a: 'Yes. The download is free and there’s no account. You use the agent CLIs you already have, under their own plans.',
  },
  {
    q: 'Does my code leave my machine?',
    a: 'NEXUS itself sends nothing: no telemetry, no sync. Your code only goes where the agents you run send it, exactly as when you use those CLIs in a terminal.',
  },
  {
    q: 'Which agents does it work with?',
    a: 'Claude Code, OpenAI Codex, Antigravity CLI and OpenCode are detected automatically. Any other command-line agent can be added as a custom profile.',
  },
  {
    q: 'Will agents change my working copy?',
    a: 'No. Each task runs in its own Git worktree on its own branch. Your checkout only changes when you merge a branch you’ve reviewed.',
  },
  {
    q: 'Why does Windows warn me about the installer?',
    a: 'The installer isn’t code-signed yet, so SmartScreen doesn’t recognise it. Choose More info, then Run anyway, and compare the SHA-256 checksum above if you want to verify the file.',
  },
];

function platformAnswer(release: ReleaseInfo): string {
  const extra = (['mac', 'linux'] as Platform[]).filter((p) => release.assets[p]);
  if (extra.length === 2) {
    return 'Yes. Download the macOS or Linux build above. They aren’t signed yet, so the first launch may need an extra confirmation.';
  }
  if (extra.length === 1) {
    return `There’s a ${PLATFORM_LABEL[extra[0]!]} build above. For other systems, build from source with Rust, Node.js 20 and Git.`;
  }
  return 'Not as an installer yet. NEXUS is built with Tauri, so you can build it from source on macOS or Linux with Rust, Node.js 20 and Git.';
}

export function Faq({ release }: { release: ReleaseInfo }) {
  const items = [...FAQ, { q: 'Is there a macOS or Linux version?', a: platformAnswer(release) }];
  return (
    <section className="section" id="faq" aria-labelledby="faq-title">
      <div className="container narrow">
        <div className="section-heading">
          <h2 className="title-1" id="faq-title">
            Questions
          </h2>
        </div>
        <div className="list-group faq-list">
          {items.map((item) => (
            <details key={item.q} className="faq-item">
              <summary>
                <span>{item.q}</span>
                <Icon name="chevron" className="icon faq-chevron" />
              </summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
