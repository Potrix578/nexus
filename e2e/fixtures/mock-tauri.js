// Fake Tauri IPC bridge with fixture data, injected before the app loads so the UI can be
// exercised in a plain browser (Playwright smoke tests). Commands it doesn't know return [] for
// list-like calls and null otherwise, like an empty backend.
(() => {
  const now = Date.now();
  const iso = (minsAgo) => new Date(now - minsAgo * 60000).toISOString();

  const policy = {
    agent_launch: 'ask_before_run',
    protected_git_ops: 'ask_before_run',
    shell_execution: 'ask_before_run',
    protected_branches: ['main', 'master'],
    claude_permission_mode: 'acceptEdits',
  };
  const workspaces = [
    {
      id: 'ws-1',
      name: 'acme-api',
      root_path: 'C:\\dev\\acme-api',
      default_branch: 'main',
      permission_policy: policy,
      created_at: iso(3000),
      updated_at: iso(30),
    },
    {
      id: 'ws-2',
      name: 'web-dashboard',
      root_path: 'C:\\dev\\web-dashboard',
      default_branch: 'main',
      permission_policy: policy,
      created_at: iso(5000),
      updated_at: iso(300),
    },
  ];
  const caps = {
    supports_structured_stream: true,
    supports_resume: true,
    supports_model_selection: true,
    supports_interrupt: true,
    supports_permission_mode: true,
    supports_pty_interactive: false,
    supports_multi_turn: true,
  };
  const profiles = [
    ['builtin-claude-code', 'claude_code', 'Claude Code', 'sonnet'],
    ['builtin-codex', 'codex', 'OpenAI Codex', null],
    ['builtin-gemini-cli', 'gemini_cli', 'Gemini CLI', null],
    ['builtin-opencode', 'opencode', 'OpenCode', null],
  ].map(([id, provider, display_name, default_model]) => ({
    id,
    provider,
    display_name,
    executable_override: null,
    default_model,
    default_args: [],
    env_allowlist: [],
    enabled: true,
    is_custom: false,
    created_at: iso(9000),
    updated_at: iso(9000),
  }));
  const detected = [
    {
      profile_id: 'builtin-claude-code',
      provider: 'claude_code',
      agent_name: 'Claude Code',
      installed: true,
      executable_path: 'C:\\Users\\dev\\AppData\\Roaming\\npm\\claude.cmd',
      version: '2.4.1',
      capabilities: caps,
      default_model: 'sonnet',
      available_models: ['sonnet', 'opus', 'haiku'],
      detection_error: null,
      checked_at: iso(1),
    },
    {
      profile_id: 'builtin-codex',
      provider: 'codex',
      agent_name: 'OpenAI Codex',
      installed: true,
      executable_path: 'C:\\Users\\dev\\AppData\\Roaming\\npm\\codex.cmd',
      version: '0.48.0',
      capabilities: { ...caps, supports_permission_mode: false },
      default_model: null,
      available_models: ['gpt-5-codex'],
      detection_error: null,
      checked_at: iso(1),
    },
    {
      profile_id: 'builtin-gemini-cli',
      provider: 'gemini_cli',
      agent_name: 'Gemini CLI',
      installed: false,
      executable_path: null,
      version: null,
      capabilities: caps,
      default_model: null,
      available_models: [],
      detection_error: "Gemini CLI ('gemini') not found on PATH",
      checked_at: iso(1),
    },
    {
      profile_id: 'builtin-opencode',
      provider: 'opencode',
      agent_name: 'OpenCode',
      installed: false,
      executable_path: null,
      version: null,
      capabilities: caps,
      default_model: null,
      available_models: [],
      detection_error: "OpenCode ('opencode') not found on PATH",
      checked_at: iso(1),
    },
  ];
  const missions = [
    {
      id: 'm-1',
      workspace_id: 'ws-1',
      name: 'Auth service hardening',
      description:
        'Add rate limiting, refresh-token rotation and audit logging to the auth service.',
      status: 'running',
      max_concurrency: 3,
      approval_policy: 'ask_before_run',
      base_branch: 'main',
      created_at: iso(240),
      updated_at: iso(2),
    },
    {
      id: 'm-2',
      workspace_id: 'ws-1',
      name: 'Migrate to Postgres 17',
      description: 'Upgrade driver, fix deprecated queries.',
      status: 'draft',
      max_concurrency: 2,
      approval_policy: 'ask_before_run',
      base_branch: 'main',
      created_at: iso(1440),
      updated_at: iso(600),
    },
    {
      id: 'm-3',
      workspace_id: 'ws-1',
      name: 'Docs refresh',
      description: '',
      status: 'completed',
      max_concurrency: 2,
      approval_policy: 'allow_isolated_worktree',
      base_branch: 'main',
      created_at: iso(4000),
      updated_at: iso(3000),
    },
  ];
  const mk = (id, title, state, x, y, extra = {}) => ({
    id,
    mission_id: 'm-1',
    title,
    description: '',
    prompt: `Implement: ${title}. Keep changes minimal and add tests.`,
    state,
    priority: 'normal',
    execution_mode: 'write_isolated',
    agent_profile_id: 'builtin-claude-code',
    model_override: null,
    max_retries: 1,
    retry_count: 0,
    retry_backoff_secs: 5,
    timeout_secs: 1800,
    approval_mode: 'inherit',
    pos_x: x,
    pos_y: y,
    current_session_id: null,
    current_worktree_id: null,
    last_error: null,
    paused: false,
    created_at: iso(240),
    updated_at: iso(3),
    ...extra,
  });
  const tasks = [
    mk('t-1', 'Audit current auth flows', 'succeeded', 60, 160, {
      execution_mode: 'read_only',
      priority: 'high',
    }),
    mk('t-2', 'Add Redis rate limiter', 'running', 390, 60, {
      current_session_id: 's-1',
      current_worktree_id: 'wt-1',
    }),
    mk('t-3', 'Refresh-token rotation', 'waiting_approval', 390, 250, {
      agent_profile_id: 'builtin-codex',
      priority: 'critical',
    }),
    mk('t-4', 'Audit log middleware', 'failed', 390, 440, {
      last_error: 'Agent exited with code 1: cargo test failed (3 failures)',
      retry_count: 1,
    }),
    mk('t-5', 'Integration tests', 'pending', 720, 160),
    mk('t-6', 'Update API docs', 'blocked', 1050, 160, { priority: 'low' }),
  ];
  const deps = [
    ['t-1', 't-2'],
    ['t-1', 't-3'],
    ['t-1', 't-4'],
    ['t-2', 't-5'],
    ['t-3', 't-5'],
    ['t-4', 't-5'],
    ['t-5', 't-6'],
  ].map(([u, d], i) => ({
    id: `d-${i}`,
    mission_id: 'm-1',
    upstream_task_id: u,
    downstream_task_id: d,
  }));
  const runs = [
    {
      id: 'r-1',
      mission_id: 'm-1',
      run_number: 2,
      status: 'running',
      started_at: iso(18),
      finished_at: null,
      total_tasks: 6,
      succeeded_tasks: 1,
      failed_tasks: 1,
      cancelled_tasks: 0,
    },
    {
      id: 'r-0',
      mission_id: 'm-1',
      run_number: 1,
      status: 'failed',
      started_at: iso(200),
      finished_at: iso(170),
      total_tasks: 6,
      succeeded_tasks: 1,
      failed_tasks: 2,
      cancelled_tasks: 3,
    },
  ];
  const metrics = (i, o, c, d, t) => ({
    input_tokens: i,
    output_tokens: o,
    cost_usd: c,
    duration_ms: d,
    tool_calls: t,
    turns: Math.ceil(t / 3),
  });
  const sessions = [
    {
      id: 's-1',
      mission_run_id: 'r-1',
      mission_id: 'm-1',
      task_id: 't-2',
      workspace_id: 'ws-1',
      worktree_id: 'wt-1',
      worktree_path: 'C:\\Users\\dev\\.nexus\\worktrees\\acme-api\\m-1\\t-2-a1b2c3',
      agent_profile_id: 'builtin-claude-code',
      provider: 'claude_code',
      external_session_id: 'c9f1e2',
      transport: 'structured_pipe',
      runtime_state: 'running',
      pid: 18244,
      model: 'sonnet',
      started_at: iso(9),
      ended_at: null,
      exit_code: null,
      error_message: null,
      metrics: metrics(48211, 6120, 0.42, 540000, 23),
    },
    {
      id: 's-2',
      mission_run_id: 'r-1',
      mission_id: 'm-1',
      task_id: 't-1',
      workspace_id: 'ws-1',
      worktree_id: null,
      worktree_path: null,
      agent_profile_id: 'builtin-claude-code',
      provider: 'claude_code',
      external_session_id: 'a77b10',
      transport: 'structured_pipe',
      runtime_state: 'completed',
      pid: null,
      model: 'sonnet',
      started_at: iso(18),
      ended_at: iso(10),
      exit_code: 0,
      error_message: null,
      metrics: metrics(30120, 4211, 0.27, 480000, 14),
    },
    {
      id: 's-3',
      mission_run_id: 'r-1',
      mission_id: 'm-1',
      task_id: 't-4',
      workspace_id: 'ws-1',
      worktree_id: 'wt-3',
      worktree_path: null,
      agent_profile_id: 'builtin-claude-code',
      provider: 'claude_code',
      external_session_id: null,
      transport: 'structured_pipe',
      runtime_state: 'failed',
      pid: null,
      model: 'sonnet',
      started_at: iso(9),
      ended_at: iso(4),
      exit_code: 1,
      error_message: 'cargo test failed (3 failures)',
      metrics: metrics(22004, 3005, 0.19, 300000, 11),
    },
  ];
  const worktrees = [
    {
      id: 'wt-1',
      workspace_id: 'ws-1',
      mission_id: 'm-1',
      task_id: 't-2',
      branch_name: 'nexus/m-1/t-2-a1b2c3',
      base_commit: '4f9e2c1a7b',
      base_branch: 'main',
      path: 'C:\\Users\\dev\\.nexus\\worktrees\\acme-api\\m-1\\t-2-a1b2c3',
      status: 'dirty',
      changed_files_count: 4,
      created_at: iso(9),
      cleaned_at: null,
    },
    {
      id: 'wt-3',
      workspace_id: 'ws-1',
      mission_id: 'm-1',
      task_id: 't-4',
      branch_name: 'nexus/m-1/t-4-d4e5f6',
      base_commit: '4f9e2c1a7b',
      base_branch: 'main',
      path: 'C:\\Users\\dev\\.nexus\\worktrees\\acme-api\\m-1\\t-4-d4e5f6',
      status: 'active',
      changed_files_count: 2,
      created_at: iso(9),
      cleaned_at: null,
    },
    {
      id: 'wt-0',
      workspace_id: 'ws-1',
      mission_id: 'm-3',
      task_id: null,
      branch_name: 'nexus/m-3/t-9-998877',
      base_commit: '1a2b3c4d5e',
      base_branch: 'main',
      path: 'C:\\Users\\dev\\.nexus\\worktrees\\acme-api\\m-3\\t-9-998877',
      status: 'cleaned',
      changed_files_count: 0,
      created_at: iso(4000),
      cleaned_at: iso(3000),
    },
  ];
  const approvals = [
    {
      id: 'ap-1',
      workspace_id: 'ws-1',
      mission_id: 'm-1',
      task_id: 't-3',
      session_id: null,
      kind: 'task_execution',
      title: "Run task 'Refresh-token rotation'",
      description:
        "Launch agent OpenAI Codex in write_isolated mode for mission 'Auth service hardening'",
      payload: { task_id: 't-3', execution_mode: 'write_isolated' },
      status: 'pending',
      decision_scope: null,
      decided_at: null,
      created_at: iso(2),
    },
  ];
  const evKinds = [
    ['task', 'info', 'task_state_changed', 'Task "Add Redis rate limiter" → running'],
    ['agent', 'info', 'tool_use', 'Edit src/middleware/rate_limit.rs'],
    ['agent', 'info', 'tool_use', 'Bash: cargo test -p auth'],
    ['git', 'info', 'worktree_created', 'Created worktree nexus/m-1/t-2-a1b2c3'],
    [
      'approval',
      'warn',
      'approval_requested',
      "Approval required: Run task 'Refresh-token rotation'",
    ],
    ['agent', 'error', 'session_failed', 'Audit log middleware: cargo test failed (3 failures)'],
    ['task', 'info', 'task_state_changed', 'Task "Audit current auth flows" → succeeded'],
  ];
  const events = evKinds
    .map(([category, level, kind, message], i) => ({
      id: 100 - i,
      event_id: `e-${i}`,
      timestamp: iso(i * 1.5),
      category,
      level,
      workspace_id: 'ws-1',
      mission_id: 'm-1',
      mission_run_id: 'r-1',
      task_id: 't-2',
      session_id: 's-1',
      kind,
      message,
      payload: {},
    }))
    .reverse();
  const before =
    'use axum::Router;\n\npub fn router() -> Router {\n    Router::new()\n        .route("/login", post(login))\n        .route("/refresh", post(refresh))\n}\n';
  const after =
    'use axum::Router;\nuse crate::middleware::rate_limit::RateLimitLayer;\n\npub fn router() -> Router {\n    Router::new()\n        .route("/login", post(login))\n        .route("/refresh", post(refresh))\n        .layer(RateLimitLayer::per_minute(30))\n}\n';
  const diffReport = {
    worktree_id: 'wt-1',
    branch_name: 'nexus/m-1/t-2-a1b2c3',
    base_branch: 'main',
    base_commit: '4f9e2c1a7b',
    has_conflicts: false,
    conflict_files: [],
    files: [
      {
        path: 'src/routes/auth.rs',
        status: 'modified',
        original_content: before,
        modified_content: after,
        unified_diff: '',
        language: 'rust',
        insertions: 2,
        deletions: 0,
      },
      {
        path: 'src/middleware/rate_limit.rs',
        status: 'untracked',
        original_content: '',
        modified_content: 'pub struct RateLimitLayer;\n',
        unified_diff: '',
        language: 'rust',
        insertions: 48,
        deletions: 0,
      },
      {
        path: 'src/middleware/mod.rs',
        status: 'modified',
        original_content: 'pub mod cors;\n',
        modified_content: 'pub mod cors;\npub mod rate_limit;\n',
        unified_diff: '',
        language: 'rust',
        insertions: 1,
        deletions: 0,
      },
      {
        path: 'Cargo.toml',
        status: 'modified',
        original_content: '[dependencies]\n',
        modified_content: '[dependencies]\nredis = "0.27"\n',
        unified_diff: '',
        language: 'toml',
        insertions: 1,
        deletions: 0,
      },
    ],
  };
  const files = [
    { path: 'src', name: 'src', is_dir: true, size_bytes: 0 },
    { path: 'tests', name: 'tests', is_dir: true, size_bytes: 0 },
    { path: 'Cargo.toml', name: 'Cargo.toml', is_dir: false, size_bytes: 1204 },
    { path: 'README.md', name: 'README.md', is_dir: false, size_bytes: 3380 },
  ];
  const settings = {
    default_max_concurrency: 3,
    worktree_root_dir: 'C:\\Users\\dev\\.nexus\\worktrees',
    default_shell: null,
    default_approval_policy: 'ask_before_run',
    redact_secrets: true,
    custom_redaction_patterns: [],
    telemetry_enabled: false,
  };
  const gitStatus = {
    is_git_repo: true,
    current_branch: 'main',
    head_commit: '4f9e2c1a7b',
    default_branch: 'main',
    is_dirty: true,
    changed_files_count: 3,
    untracked_files_count: 1,
    active_worktree_count: 2,
    error: null,
  };

  const handlers = {
    get_startup_recovery: () => ({
      interrupted_mission_ids: [],
      interrupted_task_ids: [],
      interrupted_session_ids: [],
      preserved_worktrees: 0,
    }),
    get_settings: () => settings,
    update_settings: (a) => a.settings,
    check_git_installation: () => ({
      installed: true,
      version: '2.47.1',
      executable_path: 'C:\\Program Files\\Git\\cmd\\git.exe',
      error: null,
    }),
    list_workspaces: () => workspaces,
    inspect_workspace_git: () => gitStatus,
    list_workspace_files: () => files,
    read_workspace_file: () => after,
    detect_agents: () => detected,
    list_agent_profiles: () => profiles,
    list_missions: (a) =>
      missions.filter((m) => !a?.workspaceId || m.workspace_id === a.workspaceId),
    get_mission_detail: (a) => ({
      mission: missions.find((m) => m.id === a.missionId) ?? missions[0],
      tasks: a.missionId === 'm-1' ? tasks : [],
      dependencies: a.missionId === 'm-1' ? deps : [],
      runs: a.missionId === 'm-1' ? runs : [],
    }),
    list_mission_runs: () => runs,
    list_sessions: () => sessions,
    get_session: (a) => sessions.find((s) => s.id === a.sessionId),
    list_worktrees: () => worktrees,
    refresh_worktree_status: (a) => worktrees.find((w) => w.id === a.worktreeId),
    inspect_worktree_diff: () => diffReport,
    check_worktree_conflicts: () => [false, []],
    list_terminals: () => [],
    scan_listening_ports: () => [
      { port: 5173, url: 'http://localhost:5173', process_name: 'node', pid: 4242 },
    ],
    get_terminal_scrollback: () => '',
    list_approvals: () => approvals,
    query_execution_events: () => events,
    create_terminal: (a) => {
      const info = {
        id: 't-' + Math.random().toString(16).slice(2, 10),
        title: a.title ?? 'shell',
        cwd: a.cwd ?? 'C:/dev',
        shell: 'pwsh.exe',
        workspace_id: null,
        task_id: null,
        worktree_id: null,
        cols: 80,
        rows: 24,
        running: true,
        created_at: new Date().toISOString(),
      };
      window.__mockLine = '';
      // Like a real PTY, the banner is printed before create_terminal has even returned.
      emitTerm(
        info.id,
        'PowerShell 7.5.0' + String.fromCharCode(13, 10) + String.fromCharCode(13, 10),
      );
      emitTerm(info.id, PROMPT());
      return info;
    },
    write_terminal: (a) => {
      for (const ch of a.data) {
        if (ch === String.fromCharCode(13)) {
          const line = window.__mockLine;
          window.__mockLine = '';
          const out = line.startsWith('echo ')
            ? line.slice(5) + String.fromCharCode(13, 10)
            : line
              ? line +
                ': command ran ' +
                String.fromCharCode(233) +
                ' ok' +
                String.fromCharCode(13, 10)
              : '';
          emitTerm(a.terminalId, String.fromCharCode(13, 10) + out + PROMPT());
        } else {
          window.__mockLine += ch;
          emitTerm(a.terminalId, ch);
        }
      }
      return null;
    },
    resize_terminal: (a) => {
      (window.__resizes ??= []).push(`${a.terminalId}:${a.cols}x${a.rows}`);
      return null;
    },
    close_terminal: () => null,
    'plugin:event|listen': (a) => {
      (window.__listeners ??= []).push(a.handler);
      return a.handler;
    },
    'plugin:event|unlisten': (a) => {
      window.__listeners = (window.__listeners ?? []).filter((h) => h !== a.eventId);
      return null;
    },
  };

  let cbId = 0;
  const PROMPT = () =>
    String.fromCharCode(27) +
    '[90mC:/dev/acme-api' +
    String.fromCharCode(27) +
    '[0m ' +
    String.fromCharCode(0x276f) +
    ' ';
  function emitTerm(id, data) {
    setTimeout(
      () =>
        (window.__listeners ?? []).forEach((h) =>
          window['_' + h]?.({
            event: 'nexus://event',
            id: 0,
            payload: {
              type: 'terminal_output',
              terminal_id: id,
              data,
              timestamp: new Date().toISOString(),
            },
          }),
        ),
      0,
    );
  }
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  window.__TAURI_INTERNALS__ = {
    metadata: {
      currentWindow: { label: 'main' },
      currentWebview: { windowLabel: 'main', label: 'main' },
    },
    transformCallback: (cb) => {
      const id = ++cbId;
      window['_' + id] = cb;
      return id;
    },
    convertFileSrc: (p) => p,
    invoke: async (cmd, args) => {
      const h = handlers[cmd];
      // Commands this fixture doesn't know: list-like ones return [] like the real backend.
      if (!h) return /^(list_|detect_|query_|search_)/.test(cmd) ? [] : null;
      return structuredClone(h(args ?? {}));
    },
  };
})();
