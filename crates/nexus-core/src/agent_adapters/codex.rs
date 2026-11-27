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

pub struct CodexAdapter;

#[async_trait]
impl AgentAdapter for CodexAdapter {
    fn provider(&self) -> AgentProvider {
        AgentProvider::Codex
    }

    fn display_name(&self) -> &'static str {
        "OpenAI Codex"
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
            "o3".to_string(),
            "o4-mini".to_string(),
            "gpt-5-codex".to_string(),
        ]
    }

    async fn detect(&self, profile: &AgentProfile) -> DetectedAgent {
        #[cfg(windows)]
        let names = &["codex.exe", "codex.cmd", "codex"];
        #[cfg(not(windows))]
        let names = &["codex"];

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
            Some("OpenAI Codex CLI ('codex') not found on PATH".into())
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
            "exec".to_string(),
            "--json".to_string(),
            "--cd".to_string(),
            req.working_dir.to_string_lossy().to_string(),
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
            args.push("resume".to_string());
            args.push(ext_id.to_string());
        }

        args.extend(req.profile.default_args.iter().cloned());
        args.push(req.prompt.clone());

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
        let thread_id = val
            .get("thread_id")
            .and_then(Value::as_str)
            .map(ToString::to_string);

        match kind {
            "thread.started" => Some(ParsedAgentEvent {
                kind: "init".into(),
                message: "Codex thread started".into(),
                payload: val,
                external_session_id: thread_id,
                metrics_delta: None,
                is_error: false,
            }),
            "item.completed" => {
                let item_type = val
                    .pointer("/item/type")
                    .and_then(Value::as_str)
                    .unwrap_or("item");
                let text = val
                    .pointer("/item/text")
                    .and_then(Value::as_str)
                    .or_else(|| val.pointer("/item/command").and_then(Value::as_str))
                    .unwrap_or(item_type)
                    .to_string();
                let is_tool = item_type == "command_execution" || item_type == "file_change";
                Some(ParsedAgentEvent {
                    kind: if is_tool {
                        "tool_use".into()
                    } else {
                        "assistant_message".into()
                    },
                    message: text,
                    payload: val,
                    external_session_id: thread_id,
                    metrics_delta: Some(SessionMetricsDelta {
                        tool_calls_inc: u64::from(is_tool),
                        turns_inc: u64::from(!is_tool),
                        ..Default::default()
                    }),
                    is_error: false,
                })
            }
            "turn.completed" => {
                let input_tokens = val.pointer("/usage/input_tokens").and_then(Value::as_u64);
                let output_tokens = val.pointer("/usage/output_tokens").and_then(Value::as_u64);
                Some(ParsedAgentEvent {
                    kind: "result".into(),
                    message: "Codex turn completed".into(),
                    payload: val,
                    external_session_id: thread_id,
                    metrics_delta: Some(SessionMetricsDelta {
                        input_tokens,
                        output_tokens,
                        ..Default::default()
                    }),
                    is_error: false,
                })
            }
            "error" | "turn.failed" => {
                let msg = val
                    .get("message")
                    .and_then(Value::as_str)
                    .unwrap_or("Codex execution error")
                    .to_string();
                Some(ParsedAgentEvent {
                    kind: "error".into(),
                    message: msg,
                    payload: val,
                    external_session_id: thread_id,
                    metrics_delta: None,
                    is_error: true,
                })
            }
            other => Some(ParsedAgentEvent {
                kind: other.to_string(),
                message: format!("Codex event: {other}"),
                payload: val,
                external_session_id: thread_id,
                metrics_delta: None,
                is_error: false,
            }),
        }
    }
}
