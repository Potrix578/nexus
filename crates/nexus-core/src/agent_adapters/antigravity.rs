use std::collections::HashMap;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::agent_adapters::{
    build_detected_agent, common_user_bin_dirs, probe_version, resolve_executable, AgentAdapter,
    AgentLaunchRequest, AgentLaunchSpec, ParsedAgentEvent, SessionMetricsDelta,
};
use crate::error::NexusResult;
use crate::models::{
    AgentCapabilities, AgentProfile, AgentProvider, DetectedAgent, SessionTransport,
};

pub struct AntigravityCliAdapter;

#[async_trait]
impl AgentAdapter for AntigravityCliAdapter {
    fn provider(&self) -> AgentProvider {
        AgentProvider::AntigravityCli
    }

    fn display_name(&self) -> &'static str {
        "Antigravity CLI"
    }

    fn capabilities(&self) -> AgentCapabilities {
        AgentCapabilities {
            supports_structured_stream: true,
            supports_resume: true,
            supports_model_selection: true,
            supports_interrupt: true,
            supports_permission_mode: true,
            supports_pty_interactive: true,
            supports_multi_turn: true,
        }
    }

    fn available_models(&self) -> Vec<String> {
        vec![
            "gemini-2.5-pro".to_string(),
            "gemini-2.5-flash".to_string(),
        ]
    }

    async fn detect(&self, profile: &AgentProfile) -> DetectedAgent {
        #[cfg(windows)]
        let names = &["agy.exe", "agy.cmd", "agy"];
        #[cfg(not(windows))]
        let names = &["agy"];

        let exe = resolve_executable(
            profile.executable_override.as_deref(),
            names,
            &common_user_bin_dirs(),
        );
        let version = match &exe {
            Some(path) => probe_version(path, &["--version"]).await,
            None => None,
        };
        let err = if exe.is_none() {
            Some("Antigravity CLI ('agy') not found on PATH".into())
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
        let mut args = vec![
            "-p".to_string(),
            req.prompt.clone(),
            "--output-format".to_string(),
            "stream-json".to_string(),
        ];

        if let Some(model) = req
            .model
            .as_deref()
            .or(req.profile.default_model.as_deref())
            .filter(|m| !m.trim().is_empty())
        {
            args.push("--model".to_string());
            args.push(model.to_string());
        }

        if let Some(ext_id) = req
            .resume_session_id
            .as_deref()
            .filter(|s| !s.trim().is_empty())
        {
            args.push("--conversation".to_string());
            args.push(ext_id.to_string());
        }

        match req.permission_mode.as_str() {
            "read_only" => {
                args.push("--mode".to_string());
                args.push("plan".to_string());
            }
            "accept_edits" | "write_isolated" => {
                args.push("--mode".to_string());
                args.push("accept-edits".to_string());
            }
            "full_auto" => {
                args.push("--mode".to_string());
                args.push("auto".to_string());
            }
            _ => {}
        }

        args.extend(req.profile.default_args.iter().cloned());

        Ok(AgentLaunchSpec {
            program: req.executable.clone(),
            args,
            cwd: req.working_dir.clone(),
            env: HashMap::new(),
            transport: SessionTransport::StructuredPipe,
            initial_stdin: None,
            close_stdin_immediately: true,
        })
    }

    fn parse_structured_line(&self, line: &str) -> Option<ParsedAgentEvent> {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            return None;
        }
        let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
            return Some(ParsedAgentEvent {
                kind: "stdout".into(),
                message: trimmed.to_string(),
                payload: json!({ "raw": trimmed }),
                external_session_id: None,
                metrics_delta: None,
                is_error: false,
            });
        };

        let kind = val.get("type").and_then(Value::as_str).unwrap_or("event");
        let ext_id = val
            .get("conversation_id")
            .or_else(|| val.get("session_id"))
            .and_then(Value::as_str)
            .map(ToString::to_string);

        match kind {
            "init" | "system" => Some(ParsedAgentEvent {
                kind: "init".into(),
                message: "Antigravity CLI session initialized".into(),
                payload: val,
                external_session_id: ext_id,
                metrics_delta: None,
                is_error: false,
            }),
            "assistant" | "message" => {
                let text = val
                    .get("content")
                    .or_else(|| val.get("text"))
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let is_delta = val.get("delta").and_then(Value::as_bool).unwrap_or(false);
                Some(ParsedAgentEvent {
                    kind: if is_delta {
                        "assistant_delta".into()
                    } else {
                        "assistant_message".into()
                    },
                    message: text,
                    payload: val,
                    external_session_id: ext_id,
                    metrics_delta: if is_delta {
                        None
                    } else {
                        Some(SessionMetricsDelta {
                            turns_inc: 1,
                            ..Default::default()
                        })
                    },
                    is_error: false,
                })
            }
            "tool_use" | "tool_call" => {
                let name = val
                    .get("tool_name")
                    .or_else(|| val.get("name"))
                    .and_then(Value::as_str)
                    .unwrap_or("tool");
                Some(ParsedAgentEvent {
                    kind: "tool_use".into(),
                    message: format!("Tool call: {name}"),
                    payload: val,
                    external_session_id: ext_id,
                    metrics_delta: Some(SessionMetricsDelta {
                        tool_calls_inc: 1,
                        ..Default::default()
                    }),
                    is_error: false,
                })
            }
            "result" => {
                let status = val.get("status").and_then(Value::as_str).unwrap_or("ok");
                let is_error = val.get("is_error").and_then(Value::as_bool).unwrap_or(false)
                    || (status != "success" && status != "ok");
                let input_tokens = val
                    .pointer("/usage/input_tokens")
                    .or_else(|| val.pointer("/stats/input_tokens"))
                    .and_then(Value::as_u64);
                let output_tokens = val
                    .pointer("/usage/output_tokens")
                    .or_else(|| val.pointer("/stats/output_tokens"))
                    .and_then(Value::as_u64);
                let duration_ms = val
                    .get("duration_ms")
                    .or_else(|| val.pointer("/stats/duration_ms"))
                    .and_then(Value::as_u64);
                let cost_usd = val.get("total_cost_usd").and_then(Value::as_f64);
                Some(ParsedAgentEvent {
                    kind: if is_error { "error".into() } else { "result".into() },
                    message: format!("Antigravity CLI finished ({status})"),
                    payload: val,
                    external_session_id: ext_id,
                    metrics_delta: Some(SessionMetricsDelta {
                        input_tokens,
                        output_tokens,
                        cost_usd,
                        duration_ms,
                        ..Default::default()
                    }),
                    is_error,
                })
            }
            other => {
                let is_err = other == "error";
                Some(ParsedAgentEvent {
                    kind: other.to_string(),
                    message: format!("Antigravity event: {other}"),
                    payload: val,
                    external_session_id: ext_id,
                    metrics_delta: None,
                    is_error: is_err,
                })
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn builds_agy_launch_spec_and_parses_stream_json() {
        let adapter = AntigravityCliAdapter;
        let profile = AgentProfile {
            id: "builtin-antigravity-cli".into(),
            provider: AgentProvider::AntigravityCli,
            display_name: "Antigravity CLI".into(),
            executable_override: None,
            default_model: None,
            default_args: vec![],
            env_allowlist: vec![],
            enabled: true,
            is_custom: false,
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
        };
        let req = AgentLaunchRequest {
            profile,
            executable: PathBuf::from("agy"),
            working_dir: PathBuf::from("."),
            prompt: "Audit security".into(),
            model: Some("gemini-2.5-pro".into()),
            permission_mode: "read_only".into(),
            resume_session_id: Some("conv-42".into()),
            mission_id: None,
            task_id: None,
        };
        let spec = adapter.build_launch_spec(&req).unwrap();
        assert!(spec.args.contains(&"-p".to_string()));
        assert!(spec.args.contains(&"stream-json".to_string()));
        assert!(spec.args.contains(&"--conversation".to_string()));
        assert!(spec.args.contains(&"conv-42".to_string()));
        assert!(spec.args.contains(&"plan".to_string()));

        let ev = adapter
            .parse_structured_line(
                r#"{"type":"result","status":"success","conversation_id":"conv-42","usage":{"input_tokens":120,"output_tokens":45}}"#,
            )
            .unwrap();
        assert_eq!(ev.kind, "result");
        assert_eq!(ev.external_session_id.as_deref(), Some("conv-42"));
        assert!(!ev.is_error);
        let delta = ev.metrics_delta.unwrap();
        assert_eq!(delta.input_tokens, Some(120));
        assert_eq!(delta.output_tokens, Some(45));
    }
}
