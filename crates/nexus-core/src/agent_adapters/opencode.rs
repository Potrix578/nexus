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

pub struct OpenCodeAdapter;

#[async_trait]
impl AgentAdapter for OpenCodeAdapter {
    fn provider(&self) -> AgentProvider {
        AgentProvider::OpenCode
    }

    fn display_name(&self) -> &'static str {
        "OpenCode"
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
        vec![]
    }

    async fn detect(&self, profile: &AgentProfile) -> DetectedAgent {
        #[cfg(windows)]
        let names = &["opencode.exe", "opencode.cmd", "opencode"];
        #[cfg(not(windows))]
        let names = &["opencode"];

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
            Some("OpenCode CLI ('opencode') not found on PATH".into())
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
            "run".to_string(),
            "--format".to_string(),
            "json".to_string(),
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
            args.push("--session".to_string());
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
        let ext_id = val
            .get("sessionID")
            .or_else(|| val.get("session_id"))
            .and_then(Value::as_str)
            .map(ToString::to_string);
        let text = val
            .pointer("/part/text")
            .or_else(|| val.get("message"))
            .and_then(Value::as_str)
            .unwrap_or(kind)
            .to_string();

        let is_tool = kind == "tool_use";
        let is_err = kind == "error";
        let mapped_kind = match kind {
            "text" => "assistant_message".into(),
            "tool_use" => "tool_use".into(),
            "error" => "error".into(),
            other => other.to_string(),
        };

        Some(ParsedAgentEvent {
            kind: mapped_kind,
            message: text,
            payload: val,
            external_session_id: ext_id,
            metrics_delta: if is_tool {
                Some(SessionMetricsDelta {
                    tool_calls_inc: 1,
                    ..Default::default()
                })
            } else {
                None
            },
            is_error: is_err,
        })
    }
}
