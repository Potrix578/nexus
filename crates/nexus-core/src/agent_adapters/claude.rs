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

pub struct ClaudeCodeAdapter;

#[async_trait]
impl AgentAdapter for ClaudeCodeAdapter {
    fn provider(&self) -> AgentProvider {
        AgentProvider::ClaudeCode
    }

    fn display_name(&self) -> &'static str {
        "Claude Code"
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
            "sonnet".to_string(),
            "opus".to_string(),
            "haiku".to_string(),
        ]
    }

    async fn detect(&self, profile: &AgentProfile) -> DetectedAgent {
        #[cfg(windows)]
        let names = &["claude.exe", "claude.cmd", "claude"];
        #[cfg(not(windows))]
        let names = &["claude"];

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
            Some("Claude Code CLI ('claude') not found on PATH or standard install directories".into())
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
            "--output-format".to_string(),
            "stream-json".to_string(),
            "--verbose".to_string(),
            "--include-partial-messages".to_string(),
        ];

        // Map NEXUS workspace permission mode strictly (never bypassPermissions unless explicitly configured)
        let allowed_modes = ["acceptEdits", "auto", "manual", "dontAsk", "plan"];
        let perm_mode = if allowed_modes.contains(&req.permission_mode.as_str()) {
            req.permission_mode.clone()
        } else {
            "acceptEdits".to_string()
        };
        args.push("--permission-mode".to_string());
        args.push(perm_mode);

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
        args.push("--".to_string());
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

        let event_type = val.get("type").and_then(Value::as_str).unwrap_or("unknown");
        let ext_session = val
            .get("session_id")
            .and_then(Value::as_str)
            .map(ToString::to_string);

        match event_type {
            "system" => {
                let subtype = val.get("subtype").and_then(Value::as_str).unwrap_or("init");
                let model = val.get("model").and_then(Value::as_str).unwrap_or("");
                Some(ParsedAgentEvent {
                    kind: "init".into(),
                    message: format!("Claude Code initialized ({subtype}) model={model}"),
                    payload: val,
                    external_session_id: ext_session,
                    metrics_delta: None,
                    is_error: false,
                })
            }
            "stream_event" => {
                let delta_text = val
                    .pointer("/event/delta/text")
                    .and_then(Value::as_str)
                    .unwrap_or("");
                if delta_text.is_empty() {
                    return None;
                }
                Some(ParsedAgentEvent {
                    kind: "assistant_delta".into(),
                    message: delta_text.to_string(),
                    payload: json!({ "text": delta_text }),
                    external_session_id: ext_session,
                    metrics_delta: None,
                    is_error: false,
                })
            }
            "assistant" => {
                let mut texts = Vec::new();
                let mut tools = Vec::new();
                if let Some(content) = val.pointer("/message/content").and_then(Value::as_array) {
                    for block in content {
                        match block.get("type").and_then(Value::as_str) {
                            Some("text") => {
                                if let Some(t) = block.get("text").and_then(Value::as_str) {
                                    if !t.trim().is_empty() {
                                        texts.push(t.to_string());
                                    }
                                }
                            }
                            Some("tool_use") => {
                                let name = block
                                    .get("name")
                                    .and_then(Value::as_str)
                                    .unwrap_or("tool");
                                tools.push(name.to_string());
                            }
                            _ => {}
                        }
                    }
                }
                if !tools.is_empty() {
                    return Some(ParsedAgentEvent {
                        kind: "tool_use".into(),
                        message: format!("Tool call: {}", tools.join(", ")),
                        payload: val,
                        external_session_id: ext_session,
                        metrics_delta: Some(SessionMetricsDelta {
                            tool_calls_inc: tools.len() as u64,
                            ..Default::default()
                        }),
                        is_error: false,
                    });
                }
                let text = texts.join("\n");
                if text.is_empty() {
                    return None;
                }
                Some(ParsedAgentEvent {
                    kind: "assistant_message".into(),
                    message: text,
                    payload: val,
                    external_session_id: ext_session,
                    metrics_delta: Some(SessionMetricsDelta {
                        turns_inc: 1,
                        ..Default::default()
                    }),
                    is_error: false,
                })
            }
            "user" => {
                // Usually carries tool_result blocks back to Claude
                let is_tool_res = val
                    .pointer("/message/content/0/type")
                    .and_then(Value::as_str)
                    == Some("tool_result");
                if is_tool_res {
                    let is_err = val
                        .pointer("/message/content/0/is_error")
                        .and_then(Value::as_bool)
                        .unwrap_or(false);
                    Some(ParsedAgentEvent {
                        kind: "tool_result".into(),
                        message: if is_err {
                            "Tool returned an error".into()
                        } else {
                            "Tool completed".into()
                        },
                        payload: val,
                        external_session_id: ext_session,
                        metrics_delta: None,
                        is_error: is_err,
                    })
                } else {
                    None
                }
            }
            "result" => {
                let is_error = val
                    .get("is_error")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
                let result_text = val
                    .get("result")
                    .and_then(Value::as_str)
                    .unwrap_or(if is_error {
                        "Execution failed"
                    } else {
                        "Execution completed"
                    })
                    .to_string();
                let cost_usd = val.get("total_cost_usd").and_then(Value::as_f64);
                let duration_ms = val.get("duration_ms").and_then(Value::as_u64);
                let input_tokens = val.pointer("/usage/input_tokens").and_then(Value::as_u64);
                let output_tokens = val.pointer("/usage/output_tokens").and_then(Value::as_u64);

                Some(ParsedAgentEvent {
                    kind: if is_error { "error".into() } else { "result".into() },
                    message: result_text,
                    payload: val,
                    external_session_id: ext_session,
                    metrics_delta: Some(SessionMetricsDelta {
                        input_tokens,
                        output_tokens,
                        cost_usd,
                        duration_ms,
                        tool_calls_inc: 0,
                        turns_inc: 0,
                    }),
                    is_error,
                })
            }
            other => {
                let is_err = other == "error";
                let kind = other.to_string();
                let message = format!("Claude event: {other}");
                Some(ParsedAgentEvent {
                    kind,
                    message,
                    payload: val,
                    external_session_id: ext_session,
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

    #[test]
    fn parses_claude_stream_json_lifecycle() {
        let adapter = ClaudeCodeAdapter;

        let init = adapter
            .parse_structured_line(
                r#"{"type":"system","subtype":"init","session_id":"sess-abc","model":"claude-sonnet-4-5"}"#,
            )
            .unwrap();
        assert_eq!(init.kind, "init");
        assert_eq!(init.external_session_id.as_deref(), Some("sess-abc"));

        let tool = adapter
            .parse_structured_line(
                r#"{"type":"assistant","session_id":"sess-abc","message":{"content":[{"type":"tool_use","name":"Edit","input":{"file_path":"src/main.rs"}}]}}"#,
            )
            .unwrap();
        assert_eq!(tool.kind, "tool_use");
        assert_eq!(tool.metrics_delta.unwrap().tool_calls_inc, 1);

        let res = adapter
            .parse_structured_line(
                r#"{"type":"result","session_id":"sess-abc","is_error":false,"result":"All tests pass","duration_ms":4200,"total_cost_usd":0.032,"usage":{"input_tokens":1200,"output_tokens":450}}"#,
            )
            .unwrap();
        assert_eq!(res.kind, "result");
        assert!(!res.is_error);
        let m = res.metrics_delta.unwrap();
        assert_eq!(m.input_tokens, Some(1200));
        assert_eq!(m.output_tokens, Some(450));
        assert_eq!(m.duration_ms, Some(4200));
    }
}
