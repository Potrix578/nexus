import { AgentDemo } from './AgentDemo';
import { Icon } from './Icon';
import {
  PLATFORM_LABEL,
  PLATFORM_REQUIREMENTS,
  REPO_URL,
  detectPlatform,
  type ReleaseInfo,
} from '../lib/release';

export function Hero({ release }: { release: ReleaseInfo }) {
  const visitor = detectPlatform();
  // Offer the visitor's own OS when this release has it, otherwise Windows (always published).
  const platform = release.assets[visitor] ? visitor : 'windows';
  const asset = release.assets[platform];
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
          {asset && (
            <a className="button button-primary button-large" href={asset.downloadUrl}>
              <Icon name="download" />
              Download for {PLATFORM_LABEL[platform]}
            </a>
          )}
          <a className="button button-tinted button-large" href={REPO_URL} rel="noopener">
            <Icon name="github" />
            View on GitHub
          </a>
        </div>
        {asset && (
          <p className="cta-meta">
            Free for {PLATFORM_REQUIREMENTS[platform]}, {asset.sizeLabel}. No account needed.
          </p>
        )}
        {platform !== visitor && (
          <p className="os-note">
            There’s no {PLATFORM_LABEL[visitor]} installer in this release yet. You can{' '}
            <a href="#source">build NEXUS from source</a>.
          </p>
        )}
      </div>

      <div className="container hero-stage">
        <AgentDemo />
      </div>
    </section>
  );
}
