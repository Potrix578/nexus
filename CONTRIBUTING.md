# Contributing to NEXUS

Thank you for contributing to NEXUS! NEXUS is engineered as a long-term desktop developer product—please maintain strict architectural boundaries, type safety, and real test coverage.

## Architectural Guidelines

- **Keep business logic in `crates/nexus-core`**: Never place DAG scheduling, Git CLI logic, process lifecycle management, or approval decisions in React components or `src-tauri/src/commands.rs`.
- **Keep `src-tauri` thin**: Tauri commands should only unpack parameters, delegate to `NexusApplication`, and map `NexusError` to `ErrorPayload`.
- **No simulated states**: Never add mock agent output, fake activity pulses, or placeholder telemetry presented as live system data.
- **Strict TypeScript**: Keep `npm run typecheck` and `npm run lint` warning-free (`--max-warnings=0`).
- **Clean Rust error handling**: Return `NexusResult<T>` everywhere in `nexus-core`; avoid `.unwrap()` in non-test production paths.

## Adding a New Agent Adapter

1. Add a new `AgentProvider` variant in `crates/nexus-core/src/models.rs` and mirror it in `src/types/nexus.ts`.
2. Create `crates/nexus-core/src/agent_adapters/<provider>.rs` implementing `AgentAdapter`.
3. Register the adapter in `AgentRegistry::new` and seed its default built-in profile in `Database::seed_builtin_agent_profiles`.
4. Add unit tests verifying launch argument construction and structured event parsing.
5. Document the adapter protocol in `AGENT_ADAPTERS.md`.

## Before Opening a Pull Request

Run the full verification suite:

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
npm run typecheck
npm run lint
npm run test
npm run build
```
