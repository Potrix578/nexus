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

pub struct GeminiCliAdapter;

#[async_trait]
impl AgentAdapter for GeminiCliAdapter {
    fn provider(&self) -> AgentProvider {
        AgentProvider::GeminiCli
    }

    fn display_name(&self) -> &'static str {
        "Gemini CLI"
    }

    fn capabilities(&self) -> AgentCapabilities {
        AgentCapabilities {
            supports_structured_stream: true,
            supports_resume: true,
            supports_model_selection: true,
            supports_interrupt: true,
            supports_permission_mode: false,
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
        let names = &["gemini.exe", "gemini.cmd", "gemini"];
        #[cfg(not(windows))]
        let names = &["gemini"];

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
            Some("Gemini CLI ('gemini') not found on PATH".into())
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
            args.push("--resume".to_string());
            args.push(ext_id.to_string());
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
            .get("session_id")
            .and_then(Value::as_str)
            .map(ToString::to_string);

        match kind {
            "init" => Some(ParsedAgentEvent {
                kind: "init".into(),
                message: "Gemini CLI session initialized".into(),
                payload: val,
                external_session_id: ext_id,
                metrics_delta: None,
                is_error: false,
            }),
            "message" => {
                let text = val
                    .get("content")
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
            "tool_use" => {
                let name = val
                    .get("tool_name")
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
                let is_error = status != "success" && status != "ok";
                let input_tokens = val.pointer("/stats/input_tokens").and_then(Value::as_u64);
                let output_tokens = val.pointer("/stats/output_tokens").and_then(Value::as_u64);
                let duration_ms = val.pointer("/stats/duration_ms").and_then(Value::as_u64);
                Some(ParsedAgentEvent {
                    kind: if is_error { "error".into() } else { "result".into() },
                    message: format!("Gemini CLI finished ({status})"),
                    payload: val,
                    external_session_id: ext_id,
                    metrics_delta: Some(SessionMetricsDelta {
                        input_tokens,
                        output_tokens,
                        duration_ms,
                        ..Default::default()
                    }),
                    is_error,
                })
            }
            other => {
                let is_err = other == "error";
                let kind = other.to_string();
                let message = format!("Gemini event: {other}");
                Some(ParsedAgentEvent {
                    kind,
                    message,
                    payload: val,
                    external_session_id: ext_id,
                    metrics_delta: None,
                    is_error: is_err,
                })
            }
        }
    }
}
