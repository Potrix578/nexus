pub mod antigravity;
pub mod claude;
pub mod codex;
pub mod gemini;
pub mod generic;
pub mod opencode;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

use async_trait::async_trait;
use chrono::Utc;
use serde_json::Value;
use tokio::process::Command;

use crate::error::{NexusError, NexusResult};
use crate::models::{
    AgentCapabilities, AgentProfile, AgentProvider, DetectedAgent, SessionTransport,
};
use crate::persistence::Database;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone)]
pub struct AgentLaunchRequest {
    pub profile: AgentProfile,
    pub executable: PathBuf,
    pub working_dir: PathBuf,
    pub prompt: String,
    pub model: Option<String>,
    pub permission_mode: String,
    pub resume_session_id: Option<String>,
    pub mission_id: Option<String>,
    pub task_id: Option<String>,
}

#[derive(Debug, Clone)]
pub struct AgentLaunchSpec {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub env: HashMap<String, String>,
    pub transport: SessionTransport,
    pub initial_stdin: Option<String>,
    pub close_stdin_immediately: bool,
}

#[derive(Debug, Clone, Default)]
pub struct SessionMetricsDelta {
    pub input_tokens: Option<u64>,
    pub output_tokens: Option<u64>,
    pub cost_usd: Option<f64>,
    pub duration_ms: Option<u64>,
    pub tool_calls_inc: u64,
    pub turns_inc: u64,
}

#[derive(Debug, Clone)]
pub struct ParsedAgentEvent {
    pub kind: String,
    pub message: String,
    pub payload: Value,
    pub external_session_id: Option<String>,
    pub metrics_delta: Option<SessionMetricsDelta>,
    pub is_error: bool,
}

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

pub struct AgentRegistry {
    db: Database,
    adapters: HashMap<AgentProvider, Arc<dyn AgentAdapter>>,
    last_detected: RwLock<HashMap<String, DetectedAgent>>,
}

impl AgentRegistry {
    pub fn new(db: Database) -> Self {
        let mut adapters: HashMap<AgentProvider, Arc<dyn AgentAdapter>> = HashMap::new();
        adapters.insert(AgentProvider::ClaudeCode, Arc::new(claude::ClaudeCodeAdapter));
        adapters.insert(AgentProvider::Codex, Arc::new(codex::CodexAdapter));
        adapters.insert(
            AgentProvider::AntigravityCli,
            Arc::new(antigravity::AntigravityCliAdapter),
        );
        adapters.insert(AgentProvider::GeminiCli, Arc::new(gemini::GeminiCliAdapter));
        adapters.insert(AgentProvider::OpenCode, Arc::new(opencode::OpenCodeAdapter));
        adapters.insert(AgentProvider::GenericCli, Arc::new(generic::GenericCliAdapter));

        Self {
            db,
            adapters,
            last_detected: RwLock::new(HashMap::new()),
        }
    }

    pub fn adapter_for(&self, provider: AgentProvider) -> NexusResult<Arc<dyn AgentAdapter>> {
        self.adapters
            .get(&provider)
            .cloned()
            .ok_or_else(|| NexusError::AgentUnavailable(format!("no adapter for {:?}", provider)))
    }

    pub async fn detect_all(&self) -> NexusResult<Vec<DetectedAgent>> {
        let profiles = self.db.list_agent_profiles()?;
        let mut handles = Vec::with_capacity(profiles.len());
        for profile in profiles {
            if let Ok(adapter) = self.adapter_for(profile.provider) {
                handles.push(tokio::spawn(async move { adapter.detect(&profile).await }));
            }
        }

        let mut results = Vec::with_capacity(handles.len());
        for h in handles {
            if let Ok(det) = h.await {
                results.push(det);
            }
        }
        results.sort_by(|a, b| {
            b.installed
                .cmp(&a.installed)
                .then_with(|| a.agent_name.cmp(&b.agent_name))
        });

        if let Ok(mut cache) = self.last_detected.write() {
            cache.clear();
            for d in &results {
                cache.insert(d.profile_id.clone(), d.clone());
            }
        }

        Ok(results)
    }

    pub async fn detect_profile(&self, profile_id: &str) -> NexusResult<DetectedAgent> {
        let profile = self.db.get_agent_profile(profile_id)?;
        let adapter = self.adapter_for(profile.provider)?;
        let det = adapter.detect(&profile).await;
        if let Ok(mut cache) = self.last_detected.write() {
            cache.insert(profile.id.clone(), det.clone());
        }
        Ok(det)
    }

    pub fn cached_detections(&self) -> Vec<DetectedAgent> {
        self.last_detected
            .read()
            .map(|m| m.values().cloned().collect())
            .unwrap_or_default()
    }
}

/// Shared executable discovery utility used across adapters.
pub(crate) fn resolve_executable(
    override_path: Option<&str>,
    binary_names: &[&str],
    extra_dirs: &[PathBuf],
) -> Option<PathBuf> {
    if let Some(ov) = override_path.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(ov);
        if p.exists() && p.is_file() {
            return Some(p);
        }
        if let Ok(found) = which::which(ov) {
            return Some(found);
        }
        return None;
    }

    for name in binary_names {
        if let Ok(found) = which::which(name) {
            return Some(found);
        }
    }

    for dir in extra_dirs {
        for name in binary_names {
            let candidate = dir.join(name);
            if candidate.exists() && candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    None
}

pub(crate) fn common_user_bin_dirs() -> Vec<PathBuf> {
    let mut dirs_out = Vec::new();
    if let Some(home) = dirs::home_dir() {
        dirs_out.push(home.join(".local").join("bin"));
        dirs_out.push(home.join(".cargo").join("bin"));
        dirs_out.push(home.join(".opencode").join("bin"));
        dirs_out.push(home.join(".agy").join("bin"));
    }
    #[cfg(windows)]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            dirs_out.push(PathBuf::from(appdata).join("npm"));
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            dirs_out.push(PathBuf::from(&local).join("agy").join("bin"));
            dirs_out.push(PathBuf::from(local).join("Programs"));
        }
    }
    dirs_out
}

pub(crate) async fn probe_version(exe: &Path, args: &[&str]) -> Option<String> {
    let mut cmd = build_probe_command(exe, args);
    let out = tokio::time::timeout(std::time::Duration::from_secs(4), cmd.output())
        .await
        .ok()?
        .ok()?;
    let raw = if out.status.success() {
        String::from_utf8_lossy(&out.stdout).to_string()
    } else {
        String::from_utf8_lossy(&out.stderr).to_string()
    };
    let first_line = raw
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(ToString::to_string);
    first_line
}

fn build_probe_command(exe: &Path, args: &[&str]) -> Command {
    #[cfg(windows)]
    {
        let ext = exe
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if ext == "cmd" || ext == "bat" {
            let mut cmd = Command::new("cmd.exe");
            cmd.arg("/D").arg("/C").arg(exe);
            cmd.args(args);
            cmd.creation_flags(CREATE_NO_WINDOW);
            return cmd;
        }
        let mut cmd = Command::new(exe);
        cmd.args(args);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }

    #[cfg(not(windows))]
    {
        let mut cmd = Command::new(exe);
        cmd.args(args);
        cmd
    }
}

pub(crate) fn build_detected_agent(
    profile: &AgentProfile,
    capabilities: AgentCapabilities,
    available_models: Vec<String>,
    exe: Option<PathBuf>,
    version: Option<String>,
    detection_error: Option<String>,
) -> DetectedAgent {
    DetectedAgent {
        profile_id: profile.id.clone(),
        provider: profile.provider,
        agent_name: profile.display_name.clone(),
        installed: exe.is_some(),
        executable_path: exe.map(|p| p.to_string_lossy().to_string()),
        version,
        capabilities,
        default_model: profile.default_model.clone(),
        available_models,
        detection_error,
        checked_at: Utc::now(),
    }
}
