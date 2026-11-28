import { useEffect, useRef, useState } from 'react';

import { usePrefersReducedMotion } from '../lib/release';

type LineKind = 'prompt' | 'step' | 'ok';

interface Line {
  at: number; // ms from the start of the loop
  kind: LineKind;
  text: string;
  diff?: string;
}

interface AgentScript {
  agent: string;
  branch: string;
  files: number;
  lines: Line[];
}

// An illustrative run: three agents, three branches, one shared clock.
const SCRIPTS: AgentScript[] = [
  {
    agent: 'Claude Code',
    branch: 'nexus/auth-tokens',
    files: 2,
    lines: [
      { at: 0, kind: 'prompt', text: 'Add refresh-token rotation' },
      { at: 1100, kind: 'step', text: 'Read src/auth/jwt.ts' },
      { at: 2000, kind: 'step', text: 'Edit src/auth/refresh.ts', diff: '+64 −8' },
      { at: 2900, kind: 'step', text: 'Edit src/auth/jwt.ts', diff: '+12 −3' },
      { at: 3800, kind: 'step', text: 'Run cargo test -p auth' },
      { at: 5300, kind: 'ok', text: '18 tests passed' },
    ],
  },
  {
    agent: 'Codex',
    branch: 'nexus/rate-limit',
    files: 2,
    lines: [
      { at: 300, kind: 'prompt', text: 'Add a Redis rate limiter' },
      { at: 1400, kind: 'step', text: 'Read crates/api/router.rs' },
      { at: 2400, kind: 'step', text: 'Create crates/api/rate_limit.rs', diff: '+84' },
      { at: 3500, kind: 'step', text: 'Edit crates/api/router.rs', diff: '+6 −1' },
      { at: 4400, kind: 'step', text: 'Run cargo check' },
      { at: 5700, kind: 'ok', text: 'Build succeeded' },
    ],
  },
  {
    agent: 'Antigravity',
    branch: 'nexus/api-docs',
    files: 2,
    lines: [
      { at: 600, kind: 'prompt', text: 'Document the public API' },
      { at: 1700, kind: 'step', text: 'Scan 14 route handlers' },
      { at: 2900, kind: 'step', text: 'Write docs/api.md', diff: '+212' },
      { at: 4100, kind: 'step', text: 'Edit README.md', diff: '+9 −2' },
      { at: 4900, kind: 'ok', text: '14 endpoints documented' },
    ],
  },
];

const TYPE_MS_PER_CHAR = 32;
const READY_AT = 6200;
const LOOP_MS = 11000;
const END_STATE = LOOP_MS - 1;

const doneAt = (s: AgentScript) => s.lines[s.lines.length - 1]!.at;

export function AgentDemo() {
  const reducedMotion = usePrefersReducedMotion();
  const [elapsed, setElapsed] = useState(reducedMotion ? END_STATE : 0);
  const rootRef = useRef<HTMLDivElement>(null);
  const visible = useRef(true);

  // Pause while scrolled out of view; there's no point animating what nobody sees.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      visible.current = Boolean(entry?.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      setElapsed(END_STATE);
      return;
    }
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      if (visible.current) setElapsed((e) => (e + dt) % LOOP_MS);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion]);

  const ready = elapsed >= READY_AT;
  const totalFiles = SCRIPTS.reduce((n, s) => n + s.files, 0);

  return (
    <div
      ref={rootRef}
      className="demo"
      role="img"
      aria-label="Animated example: Claude Code, Codex and Antigravity work at the same time, each on its own branch. When all three finish, their six changed files are ready for review."
    >
      <div className="demo-window" aria-hidden="true">
        <div className="demo-titlebar">
          <span className="demo-title">
            <LogoMarkSmall />
            acme-api
          </span>

          {/* Dynamic Island: grows from a status pill into the "ready for review" summary. */}
          <div className={`island ${ready ? 'is-expanded' : ''}`}>
            <div className="island-compact">
              <span className="island-live" />
              <span>3 agents running</span>
            </div>
            <div className="island-expanded">
              <span className="island-check">✓</span>
              <span className="island-text">
                <strong>Ready for review</strong>
                <span>3 branches, {totalFiles} files changed</span>
              </span>
              <span className="island-action">Review</span>
            </div>
          </div>

          <span className="demo-controls">
            <i />
            <i />
            <i />
          </span>
        </div>

        <div className="demo-panes">
          {SCRIPTS.map((script) => {
            const finished = elapsed >= doneAt(script);
            const shown = script.lines.filter((l) => l.at <= elapsed);
            return (
              <section key={script.agent} className="demo-pane">
                <header className="demo-pane-head">
                  <span className={`demo-status ${finished ? 'is-done' : 'is-live'}`} />
                  <span className="demo-agent">{script.agent}</span>
                  <span className="demo-branch">{script.branch}</span>
                </header>
                <div className="demo-log">
                  {shown.map((line, i) => {
                    const isLast = i === shown.length - 1;
                    const typed =
                      line.kind === 'prompt'
                        ? line.text.slice(
                            0,
                            Math.max(0, Math.floor((elapsed - line.at) / TYPE_MS_PER_CHAR)),
                          )
                        : line.text;
                    return (
                      <div key={line.at} className={`demo-line demo-${line.kind}`}>
                        <span className="demo-glyph">
                          {line.kind === 'prompt' ? '›' : line.kind === 'ok' ? '✓' : '·'}
                        </span>
                        <span className="demo-text">
                          {typed}
                          {line.diff && <span className="demo-diff">{line.diff}</span>}
                          {isLast && !finished && <span className="demo-caret" />}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function LogoMarkSmall() {
  return (
    <svg className="demo-logo" viewBox="0 0 100 100">
      <path d="M6 6h24l40 56V6h24v88H70L30 38v56H6z" />
    </svg>
  );
}
