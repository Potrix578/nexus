import { AgentDemo } from './AgentDemo';
import { Icon } from './Icon';
import { REPO_URL, isWindowsVisitor, type ReleaseInfo } from '../lib/release';

export function Hero({ release }: { release: ReleaseInfo }) {
  const onWindows = isWindowsVisitor();
  return (
    <section className="hero" id="top">
      <div className="container hero-copy">
        <a className="hero-pill" href={release.notesUrl} rel="noopener">
          <span className="hero-pill-dot" />
          Version {release.version} is out
          <Icon name="chevron" className="icon icon-sm" />
        </a>
        <h1 className="large-title">Run every coding agent at once. Each on its own branch.</h1>
        <p className="lede">
          NEXUS runs Claude Code, Codex, Antigravity and OpenCode side by side. Every agent works in
          its own Git worktree, so none of them touch your checkout or each other, and you review
          every diff before it merges.
        </p>
        <div className="cta-row">
          <a className="button button-primary button-large" href={release.downloadUrl}>
            <Icon name="download" />
            Download for Windows
          </a>
          <a className="button button-tinted button-large" href={REPO_URL} rel="noopener">
            <Icon name="github" />
            View on GitHub
          </a>
        </div>
        <p className="cta-meta">
          Free for Windows 10 and 11, {release.sizeLabel}. No account needed.
        </p>
        {!onWindows && (
          <p className="os-note">
            NEXUS is available for Windows only for now. On macOS or Linux you can{' '}
            <a href="#source">build it from source</a>.
          </p>
        )}
      </div>

      <div className="container hero-stage">
        <AgentDemo />
      </div>
    </section>
  );
}
