use serde::{Deserialize, Serialize};
use thiserror::Error;

pub type NexusResult<T> = Result<T, NexusError>;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ErrorPayload {
    pub code: String,
    pub message: String,
    pub recoverable: bool,
    pub details: Option<String>,
}

#[derive(Debug, Error)]
pub enum NexusError {
    #[error("not found: {0}")]
    NotFound(String),

    #[error("validation error: {0}")]
    Validation(String),

    #[error("cycle detected in task dependency graph: {0}")]
    CycleDetected(String),

    #[error("conflict error: {0}")]
    Conflict(String),

    #[error("permission denied: {0}")]
    PermissionDenied(String),

    #[error("approval required: {approval_id} — {reason}")]
    ApprovalRequired {
        approval_id: String,
        reason: String,
    },

    #[error("git not installed or unavailable: {0}")]
    GitUnavailable(String),

    #[error("git operation failed: {0}")]
    GitFailed(String),

    #[error("agent unavailable: {0}")]
    AgentUnavailable(String),

    #[error("process error: {0}")]
    Process(String),

    #[error("terminal error: {0}")]
    Terminal(String),

    #[error("database error: {0}")]
    Database(String),

    #[error("io error: {0}")]
    Io(#[from] std::io::Error),

    #[error("serialization error: {0}")]
    Serialization(#[from] serde_json::Error),

    #[error("internal error: {0}")]
    Internal(String),
}

impl From<rusqlite::Error> for NexusError {
    fn from(err: rusqlite::Error) -> Self {
        Self::Database(err.to_string())
    }
}

impl NexusError {
    pub fn to_payload(&self) -> ErrorPayload {
        let (code, recoverable) = match self {
            Self::NotFound(_) => ("NOT_FOUND", true),
            Self::Validation(_) => ("VALIDATION_ERROR", true),
            Self::CycleDetected(_) => ("CYCLE_DETECTED", true),
            Self::Conflict(_) => ("CONFLICT", true),
            Self::PermissionDenied(_) => ("PERMISSION_DENIED", true),
            Self::ApprovalRequired { .. } => ("APPROVAL_REQUIRED", true),
            Self::GitUnavailable(_) => ("GIT_UNAVAILABLE", true),
            Self::GitFailed(_) => ("GIT_FAILED", true),
            Self::AgentUnavailable(_) => ("AGENT_UNAVAILABLE", true),
            Self::Process(_) => ("PROCESS_ERROR", true),
            Self::Terminal(_) => ("TERMINAL_ERROR", true),
            Self::Database(_) => ("DATABASE_ERROR", false),
            Self::Io(_) => ("IO_ERROR", true),
            Self::Serialization(_) => ("SERIALIZATION_ERROR", false),
            Self::Internal(_) => ("INTERNAL_ERROR", false),
        };
        ErrorPayload {
            code: code.to_string(),
            message: self.to_string(),
            recoverable,
            details: None,
        }
    }
}
