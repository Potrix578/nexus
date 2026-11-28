import { useState } from 'react';

import { Icon } from './Icon';
import { REPO_URL, type ReleaseInfo } from '../lib/release';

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
export function Download({ release }: { release: ReleaseInfo }) {
  const info: Array<[string, React.ReactNode]> = [
    ['Version', release.version],
    ['Size', release.sizeLabel],
    ['Compatibility', 'Windows 10 and 11, 64-bit'],
    ['Installs for', 'Your user account, no admin rights needed'],
    ['File', <code key="f">{release.fileName}</code>],
  ];
  return (
    <section className="section download" id="download" aria-labelledby="download-title">
      <div className="container">
        <div className="store-card">
          <div className="store-head">
            <img
              className="store-icon"
              src="assets/nexus-icon.svg"
              alt=""
              width={112}
              height={112}
            />
            <div className="store-meta">
              <h2 className="title-1" id="download-title">
                NEXUS
              </h2>
              <p className="store-subtitle">Run every coding agent at once</p>
              <div className="store-actions">
                <a className="button button-primary button-large" href={release.downloadUrl}>
                  <Icon name="download" />
                  Download for Windows
                </a>
                <span className="store-free">Free</span>
              </div>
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
            <div className="list-row list-row-wrap">
              <dt>SHA-256</dt>
              <dd className="checksum">
                {release.sha256 ? (
                  <>
                    <code>{release.sha256}</code>
                    <CopyButton text={release.sha256} />
                  </>
                ) : (
                  <a href={release.notesUrl} rel="noopener">
                    Listed on the release page
                  </a>
                )}
              </dd>
            </div>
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
                <strong>Microsoft Edge WebView2.</strong> Built into Windows 11; on Windows 10 the
                installer fetches it if it’s missing.
              </li>
            </ul>
          </div>
          <div className="card">
            <h3 className="title-3">If Windows shows a warning</h3>
            <p>
              The installer isn’t code-signed yet, so SmartScreen may say it “protected your PC”.
              Select <em>More info</em>, then <em>Run anyway</em>. To check the file, compare its
              checksum:
            </p>
            <pre className="code">
              <code>Get-FileHash .\{release.fileName} -Algorithm SHA256</code>
            </pre>
          </div>
          <div className="card">
            <h3 className="title-3" id="source">
              On macOS or Linux
            </h3>
            <p>There’s no installer yet. With Rust, Node.js 20 and Git you can build it yourself:</p>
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
  {
    q: 'Is there a macOS or Linux version?',
    a: 'Not as an installer yet. NEXUS is built with Tauri, so you can build it from source on macOS or Linux with Rust, Node.js 20 and Git.',
  },
];

export function Faq() {
  return (
    <section className="section" id="faq" aria-labelledby="faq-title">
      <div className="container narrow">
        <div className="section-heading">
          <h2 className="title-1" id="faq-title">
            Questions
          </h2>
        </div>
        <div className="list-group faq-list">
          {FAQ.map((item) => (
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
