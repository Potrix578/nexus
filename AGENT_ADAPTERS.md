# Agent Adapters & Unified Runtime Protocol

NEXUS implements a **Bring Your Own Agent (BYOA)** architecture. Coding agents run locally using the user's existing CLI installations and credentials—NEXUS does not require a proprietary API key or custom LLM backend.

## `AgentAdapter` Interface

Defined in `crates/nexus-core/src/agent_adapters/mod.rs`:

```rust
#[async_trait]
pub trait AgentAdapter: Send + Sync {
    fn provider(&self) -> AgentProvider;
    fn display_name(&self) -> &'static str;
    fn capabilities(&self) -> AgentCapabilities;
    fn available_models(&self) -> Vec<String>;
    async fn detect(&self, profile: &AgentProfile) -> DetectedAgent;
    fn build_launch_spec(&self, req: &AgentLaunchRequest) -> NexusResult<AgentLaunchSpec>;
    fn parse_structured_line(&self, line: &str) -> Option<ParsedAgentEvent>;
}
```

### Reported Capabilities (`AgentCapabilities`)

| Field | Description |
| --- | --- |
| `supports_structured_stream` | Adapter emits machine-readable JSONL / `stream-json` events |
| `supports_resume` | Adapter captures a native session/thread ID and supports `--resume` |
| `supports_model_selection` | Adapter accepts per-task `--model` overrides |
| `supports_interrupt` | Session can be interrupted/terminated cleanly via `ProcessManager` |
| `supports_permission_mode` | Adapter maps NEXUS workspace security policy into native CLI permission flags |
| `supports_pty_interactive` | Agent can also be inspected or run in an interactive PTY terminal |
| `supports_multi_turn` | Supports follow-up instructions on an existing or resumed session |

## Built-In Provider Adapters

### 1. Claude Code (`ClaudeCodeAdapter`)
- **Detection**: Searches explicit override path, `PATH`, `~/.local/bin`, and `%APPDATA%\npm` for `claude.exe` / `claude.cmd` / `claude`; probes `claude --version`.
- **Native Protocol**: Invokes `claude -p --output-format stream-json --verbose --include-partial-messages --permission-mode <mode> [--model <model>] [--resume <session_id>] -- <prompt>`.
- **Parsed Events**: `system` (`init`, captures `session_id`), `stream_event` (`assistant_delta`), `assistant` (`assistant_message` & `tool_use`), `user` (`tool_result`), and `result` (completion status, duration, input/output tokens, USD cost).

### 2. OpenAI Codex (`CodexAdapter`)
- **Detection**: Discovers `codex` executable and probes `codex --version`.
- **Native Protocol**: Invokes `codex exec --json --cd <worktree> [--model <model>] <prompt>`.
- **Parsed Events**: `thread.started` (captures `thread_id`), `item.completed` (`tool_use` / `assistant_message`), `turn.completed` (usage metrics), `error` / `turn.failed`.

### 3. Gemini CLI (`GeminiCliAdapter`)
- **Detection**: Discovers `gemini` executable and probes `gemini --version`.
- **Native Protocol**: Invokes `gemini -p <prompt> --output-format stream-json [--model <model>] [--resume <id>]`.
- **Parsed Events**: `init`, `message` (delta & complete), `tool_use`, `result` (token stats & duration).

### 4. OpenCode (`OpenCodeAdapter`)
- **Detection**: Discovers `opencode` executable (`PATH` / `~/.opencode/bin`) and probes `opencode --version`.
- **Native Protocol**: Invokes `opencode run --format json [--model <model>] [--session <id>] <prompt>`.

### 5. Generic CLI (`GenericCliAdapter`)
- Supports arbitrary local coding CLIs or scripts with explicit executable path, per-argument template tokens (`{{prompt}}`, `{{worktree}}`, `{{model}}`, `{{task_id}}`, `{{mission_id}}`), and an explicit environment variable allowlist.
- **No Shell Injection**: Template variables are substituted per `argv` element and passed directly to `Command::args(...)`—never concatenated into a shell string.
- **Lifecycle Authority**: Runtime state (`running`, `completed`, `failed`, `cancelled`) is determined by OS process lifecycle and exit codes plus opt-in structured JSONL stdout, never by scraping terminal text as the sole source of truth.
