use std::path::PathBuf;
use std::sync::RwLock;

use crate::error::{NexusError, NexusResult};
use crate::models::AppSettings;
use crate::persistence::Database;

const SETTINGS_KEY: &str = "app_settings";

pub struct SettingsManager {
    db: Database,
    default_worktree_root: String,
    cache: RwLock<AppSettings>,
}

impl SettingsManager {
    pub fn new(db: Database, default_worktree_root: PathBuf) -> NexusResult<Self> {
        let root_str = default_worktree_root.to_string_lossy().to_string();
        let initial = match db.get_setting(SETTINGS_KEY)? {
            Some(val) => serde_json::from_value(val)
                .unwrap_or_else(|_| AppSettings::default_with_worktree_root(root_str.clone())),
            None => {
                let defaults = AppSettings::default_with_worktree_root(root_str.clone());
                let val = serde_json::to_value(&defaults)?;
                db.set_setting(SETTINGS_KEY, &val)?;
                defaults
            }
        };

        Ok(Self {
            db,
            default_worktree_root: root_str,
            cache: RwLock::new(initial),
        })
    }

    pub fn get(&self) -> AppSettings {
        self.cache
            .read()
            .map(|g| g.clone())
            .unwrap_or_else(|_| AppSettings::default_with_worktree_root(self.default_worktree_root.clone()))
    }

    pub fn update(&self, mut next: AppSettings) -> NexusResult<AppSettings> {
        if next.default_max_concurrency == 0 || next.default_max_concurrency > 32 {
            return Err(NexusError::Validation(
                "default_max_concurrency must be between 1 and 32".to_string(),
            ));
        }
        if next.worktree_root_dir.trim().is_empty() {
            next.worktree_root_dir = self.default_worktree_root.clone();
        }
        next.terminal_font_size = next.terminal_font_size.clamp(10, 22);
        next.editor_font_size = next.editor_font_size.clamp(10, 22);
        next.theme = match next.theme.trim().to_lowercase().as_str() {
            "obsidian" => "obsidian".to_string(),
            "midnight" => "midnight".to_string(),
            "high_contrast" => "high_contrast".to_string(),
            _ => "obsidian".to_string(),
        };
        // Validate any custom redaction regexes before saving
        for pat in &next.custom_redaction_patterns {
            regex::Regex::new(pat).map_err(|e| {
                NexusError::Validation(format!("invalid custom redaction regex '{pat}': {e}"))
            })?;
        }
        let val = serde_json::to_value(&next)?;
        self.db.set_setting(SETTINGS_KEY, &val)?;
        if let Ok(mut guard) = self.cache.write() {
            *guard = next.clone();
        }
        Ok(next)
    }
}
