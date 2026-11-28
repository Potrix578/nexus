import { useId, useLayoutEffect, useRef, useState } from 'react';

import { Icon, IconTile, type IconName } from './Icon';

export function HowItWorks() {
  // A real three-step sequence, so the step numbers carry information.
  const steps: Array<{ icon: IconName; title: string; body: React.ReactNode }> = [
    {
      icon: 'folder',
      title: 'Add a repository',
      body: 'Point NEXUS at any local Git repository. It finds the agent CLIs you already have installed and signed in.',
    },
    {
      icon: 'branch',
      title: 'Start agents in parallel',
      body: (
        <>
          Each task gets its own worktree and branch. Files like <code>.env</code> are copied over
          and setup commands run, so every agent starts in a working project.
        </>
      ),
    },
    {
      icon: 'review',
      title: 'Review, then merge',
      body: 'Read each diff side by side, comment on any line and send the comments back to the agent. Merge only what you approve.',
    },
  ];
  return (
    <section className="section" id="how" aria-labelledby="how-title">
      <div className="container">
        <SectionHeading id="how-title" title="How it works" />
        <ol className="step-cards">
          {steps.map((s, i) => (
            <li key={s.title} className="card step-card">
              <div className="step-top">
                <IconTile name={s.icon} />
                <span className="step-number">Step {i + 1}</span>
              </div>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function SectionHeading({ id, title, subtitle }: { id: string; title: string; subtitle?: string }) {
  return (
    <div className="section-heading">
      <h2 id={id} className="title-1">
        {title}
      </h2>
      {subtitle && <p className="section-subtitle">{subtitle}</p>}
    </div>
  );
}

const FEATURES = [
  {
    id: 'graph',
    label: 'Task graph',
    title: 'Plan a whole task as a graph',
    body: 'Break work into tasks, connect what depends on what, and let independent tasks run at the same time. If NEXUS closes mid-run, the mission picks up where it stopped.',
    image: 'assets/shots/dag-studio.webp',
    alt: 'The orchestration view: two finished tasks, Implement feature and Write test suite, both feeding a running Final verification task.',
  },
  {
    id: 'review',
    label: 'Review',
    title: 'Review before anything merges',
    body: 'Every change shows up as a side-by-side diff. Click a line to leave a note, then send all your notes to the agent in one go. Merges into protected branches always ask you first.',
    image: 'assets/shots/diff-review.webp',
    alt: 'A diff of src/auth/jwt.ts with an inline comment on line 42 and a button to send the comment to the agent.',
  },
  {
    id: 'preview',
    label: 'Live preview',
    title: 'Watch your app while agents work',
    body: 'NEXUS notices dev servers on localhost and opens them in a preview pane at desktop, tablet or phone size, next to the agent that is changing them.',
    image: 'assets/shots/split-preview.webp',
    alt: 'Antigravity CLI implementing a rate limiter in a terminal on the left and a live preview of localhost:5173 on the right.',
  },
  {
    id: 'git',
    label: 'Git & prompts',
    title: 'Git, files and prompts built in',
    body: 'Stage, commit, stash, pull and push without leaving the app, and open a pull request in one click. Keep a library of prompts to send to one agent or all of them.',
    image: 'assets/shots/dev-suite.webp',
    alt: 'Quick Open searching for rate_limit, a saved prompt in the prompt library, and the Git panel with branch, stash and recent commits.',
  },
];

/** iOS segmented control (WAI-ARIA tabs) with a thumb that slides to the selected segment. */
export function FeatureTabs() {
  const [active, setActive] = useState(0);
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [thumb, setThumb] = useState({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      const el = tabRefs.current[active];
      if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => window.removeEventListener('resize', measure);
  }, [active]);

  const focusTab = (i: number) => {
    const next = (i + FEATURES.length) % FEATURES.length;
    setActive(next);
    tabRefs.current[next]?.focus();
  };

  const feature = FEATURES[active]!;

  return (
    <section className="section" id="features" aria-labelledby="features-title">
      <div className="container">
        <SectionHeading
          id="features-title"
          title="Everything in one window"
          subtitle="The tools an agent session needs, without switching apps."
        />

        <div className="segmented-wrap">
          <div className="segmented" role="tablist" aria-label="Features">
            <span
              className="segmented-thumb"
              style={{ transform: `translateX(${thumb.left}px)`, width: thumb.width }}
              aria-hidden="true"
            />
            {FEATURES.map((f, i) => (
              <button
                key={f.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${f.id}`}
                aria-selected={i === active}
                aria-controls={`${baseId}-panel`}
                tabIndex={i === active ? 0 : -1}
                className="segment"
                onClick={() => setActive(i)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    focusTab(i + 1);
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    focusTab(i - 1);
                  } else if (e.key === 'Home') {
                    e.preventDefault();
                    focusTab(0);
                  } else if (e.key === 'End') {
                    e.preventDefault();
                    focusTab(FEATURES.length - 1);
                  }
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div
          className="feature-panel"
          role="tabpanel"
          id={`${baseId}-panel`}
          aria-labelledby={`${baseId}-tab-${feature.id}`}
        >
          <div className="feature-stage">
            {FEATURES.map((f, i) => (
              <img
                key={f.id}
                src={f.image}
                alt={i === active ? f.alt : ''}
                aria-hidden={i !== active}
                width={1664}
                height={944}
                loading="lazy"
                className={`feature-shot ${i === active ? 'is-active' : ''}`}
              />
            ))}
          </div>
          <div className="feature-caption" key={feature.id}>
            <h3 className="title-3">{feature.title}</h3>
            <p>{feature.body}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Principles() {
  const agents = [
    ['Claude Code', 'claude'],
    ['OpenAI Codex', 'codex'],
    ['Antigravity CLI', 'agy'],
    ['OpenCode', 'opencode'],
    ['Any other CLI', 'custom'],
  ];
  const privacy: Array<[IconName, string]> = [
    ['database', 'Projects, sessions and settings live in a local SQLite database.'],
    ['shield', 'API keys and tokens are scrubbed from logs before they are saved.'],
    ['eyeOff', 'No telemetry. Nothing is sent unless an agent you run sends it.'],
    ['lock', 'Agents work in separate worktrees, so your checkout is never modified.'],
  ];
  return (
    <section className="section" aria-label="Agents and privacy">
      <div className="container split">
        <div>
          <SectionHeading
            id="agents-title"
            title="Bring your own agent"
            subtitle="No NEXUS account or API key. It runs the agent CLIs already on your machine, with the logins you already have."
          />
          <ul className="list-group">
            {agents.map(([name, cmd]) => (
              <li key={name} className="list-row">
                <IconTile name="terminal" />
                <span className="list-label">{name}</span>
                <code className="list-detail">{cmd}</code>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <SectionHeading
            id="privacy-title"
            title="Stays on your machine"
            subtitle="NEXUS is local-first. Your code goes only where the agents you run send it."
          />
          <ul className="list-group">
            {privacy.map(([icon, text]) => (
              <li key={text} className="list-row list-row-wrap">
                <IconTile name={icon} />
                <span className="list-label">{text}</span>
                <Icon name="check" className="icon list-check" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
