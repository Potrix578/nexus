use std::collections::HashMap;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::agent_adapters::{
    build_detected_agent, common_user_bin_dirs, probe_version, resolve_executable, AgentAdapter,
    AgentLaunchRequest, AgentLaunchSpec, ParsedAgentEvent,
};
use crate::error::{NexusError, NexusResult};
use crate::models::{
    AgentCapabilities, AgentProfile, AgentProvider, DetectedAgent, SessionTransport,
};

pub struct GenericCliAdapter;

#[async_trait]
impl AgentAdapter for GenericCliAdapter {
    fn provider(&self) -> AgentProvider {
        AgentProvider::GenericCli
    }

    fn display_name(&self) -> &'static str {
        "Generic CLI Agent"
    }

    fn capabilities(&self) -> AgentCapabilities {
        AgentCapabilities {
            supports_structured_stream: false,
            supports_resume: false,
            supports_model_selection: true,
            supports_interrupt: true,
            supports_permission_mode: false,
            supports_pty_interactive: true,
            supports_multi_turn: false,
        }
    }

    fn available_models(&self) -> Vec<String> {
        vec![]
    }

    async fn detect(&self, profile: &AgentProfile) -> DetectedAgent {
        let exe = resolve_executable(
            profile.executable_override.as_deref(),
            &[],
            &common_user_bin_dirs(),
        );
        let version = match &exe {
            Some(path) => probe_version(path, &["--version"]).await,
            None => None,
        };
        let err = if exe.is_none() {
            Some("Configured executable not found on disk or PATH".into())
        } else {
            None
        };
        build_detected_agent(
            profile,
            self.capabilities(),
            self.available_models(),
            exe,
            version,
            err,
        )
    }

    fn build_launch_spec(&self, req: &AgentLaunchRequest) -> NexusResult<AgentLaunchSpec> {
        if !req.executable.exists() {
            return Err(NexusError::AgentUnavailable(format!(
                "generic CLI executable does not exist: {}",
                req.executable.display()
            )));
        }

        let model = req
            .model
            .as_deref()
            .or(req.profile.default_model.as_deref())
            .unwrap_or("");
        let worktree = req.working_dir.to_string_lossy();
        let task_id = req.task_id.as_deref().unwrap_or("");
        let mission_id = req.mission_id.as_deref().unwrap_or("");

        // Safe per-argument template substitution (never shell-interpolated!)
        let mut args = Vec::with_capacity(req.profile.default_args.len() + 1);
        let mut prompt_injected = false;
        for raw_arg in &req.profile.default_args {
            if raw_arg.contains("{{prompt}}") {
                prompt_injected = true;
            }
            let replaced = raw_arg
                .replace("{{prompt}}", &req.prompt)
                .replace("{{worktree}}", &worktree)
                .replace("{{model}}", model)
                .replace("{{task_id}}", task_id)
                .replace("{{mission_id}}", mission_id);
            args.push(replaced);
        }

        let mut env = HashMap::new();
        env.insert("NEXUS_PROMPT".to_string(), req.prompt.clone());
        env.insert("NEXUS_WORKTREE".to_string(), worktree.to_string());
        if !task_id.is_empty() {
            env.insert("NEXUS_TASK_ID".to_string(), task_id.to_string());
        }
        if !mission_id.is_empty() {
            env.insert("NEXUS_MISSION_ID".to_string(), mission_id.to_string());
        }
        for key in &req.profile.env_allowlist {
            if let Ok(val) = std::env::var(key) {
                env.insert(key.clone(), val);
            }
        }

        let initial_stdin = if prompt_injected {
            None
        } else {
            Some(req.prompt.clone())
        };

        Ok(AgentLaunchSpec {
            program: req.executable.clone(),
            args,
            cwd: req.working_dir.clone(),
            env,
            transport: SessionTransport::StructuredPipe,
            initial_stdin,
            close_stdin_immediately: true,
        })
    }

    fn parse_structured_line(&self, line: &str) -> Option<ParsedAgentEvent> {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            return None;
        }
        // Opt-in structured JSONL protocol for Generic CLI agents without fragile terminal scraping
        if trimmed.starts_with('{') {
            if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
                if let Some(kind_str) = val.get("type").and_then(Value::as_str) {
                    let kind = kind_str.to_string();
                    let is_err = kind == "error";
                    let message = val
                        .get("message")
                        .and_then(Value::as_str)
                        .unwrap_or(trimmed)
                        .to_string();
                    return Some(ParsedAgentEvent {
                        kind,
                        message,
                        payload: val,
                        external_session_id: None,
                        metrics_delta: None,
                        is_error: is_err,
                    });
                }
            }
        }

        Some(ParsedAgentEvent {
            kind: "stdout".into(),
            message: trimmed.to_string(),
            payload: json!({ "line": trimmed }),
            external_session_id: None,
            metrics_delta: None,
            is_error: false,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use std::path::PathBuf;

    #[test]
    fn generic_cli_substitutes_argv_without_shell_expansion() {
        let adapter = GenericCliAdapter;
        let exe = which::which("node").expect("node exists");
        let now = Utc::now();
        let profile = AgentProfile {
            id: "custom-1".into(),
            provider: AgentProvider::GenericCli,
            display_name: "Node Runner".into(),
            executable_override: Some(exe.to_string_lossy().to_string()),
            default_model: Some("local".into()),
            default_args: vec!["-e".into(), "console.log(process.argv[1])".into(), "{{prompt}}".into()],
            env_allowlist: vec![],
            enabled: true,
            is_custom: true,
            created_at: now,
            updated_at: now,
        };
        let spec = adapter
            .build_launch_spec(&AgentLaunchRequest {
                profile,
                executable: exe,
                working_dir: PathBuf::from("."),
                prompt: "hello; rm -rf / && $(whoami)".into(),
                model: None,
                permission_mode: "acceptEdits".into(),
                resume_session_id: None,
                mission_id: Some("m1".into()),
                task_id: Some("t1".into()),
            })
            .unwrap();

        // Metacharacters remain an inert literal argv element
        assert_eq!(spec.args[2], "hello; rm -rf / && $(whoami)");
        assert!(spec.initial_stdin.is_none());
    }
}
