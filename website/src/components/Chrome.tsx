import { Icon } from './Icon';
import { REPO_URL } from '../lib/release';

export function LogoMark({ className = 'logo-mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M6 6h24l40 56V6h24v88H70L30 38v56H6z" />
    </svg>
  );
}

export function Brand({ label }: { label: string }) {
  return (
    <a className="brand" href="#top" aria-label={label}>
      <span className="brand-tile">
        <LogoMark />
      </span>
      <span className="brand-word">NEXUS</span>
    </a>
  );
}

/** Floating glass capsule, like the tab bars in iOS 18 and visionOS. */
export function Header() {
  return (
    <header className="nav-wrap">
      <nav className="nav" aria-label="Main">
        <Brand label="NEXUS home" />
        <div className="nav-links">
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
          <a href="#faq">FAQ</a>
        </div>
        <a className="nav-icon" href={REPO_URL} rel="noopener" aria-label="NEXUS on GitHub">
          <Icon name="github" />
        </a>
        <a className="button button-primary button-small" href="#download">
          Download
        </a>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-row">
        <Brand label="Back to top" />
        <p>A local-first desktop app for coding agents.</p>
        <a href={REPO_URL} rel="noopener">
          Source on GitHub
        </a>
      </div>
    </footer>
  );
}
