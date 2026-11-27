use std::sync::RwLock;

use regex::Regex;
use serde_json::Value;

const REDACTED: &str = "[REDACTED]";

struct BuiltinRule {
    regex: Regex,
    replacement: &'static str,
}

pub struct SecretRedactor {
    builtin_rules: Vec<BuiltinRule>,
    custom_rules: RwLock<Vec<Regex>>,
    enabled: RwLock<bool>,
}

impl SecretRedactor {
    pub fn new(enabled: bool, custom_patterns: &[String]) -> Self {
        let builtin_specs: &[(&str, &str)] = &[
            // Anthropic keys
            (r"sk-ant-[A-Za-z0-9_\-]{16,}", "[REDACTED:ANTHROPIC_KEY]"),
            // OpenAI keys
            (r"sk-(?:proj-|svcacct-)?[A-Za-z0-9_\-]{20,}", "[REDACTED:OPENAI_KEY]"),
            // Google API keys
            (r"AIza[0-9A-Za-z\-_]{30,}", "[REDACTED:GOOGLE_KEY]"),
            // GitHub tokens
            (r"gh[pousr]_[A-Za-z0-9]{20,}", "[REDACTED:GITHUB_TOKEN]"),
            (r"github_pat_[A-Za-z0-9_]{20,}", "[REDACTED:GITHUB_PAT]"),
            // Slack tokens
            (r"xox[baprs]-[0-9A-Za-z\-]{10,}", "[REDACTED:SLACK_TOKEN]"),
            // AWS Access Key ID
            (r"AKIA[0-9A-Z]{16}", "[REDACTED:AWS_KEY]"),
            // Bearer authorization headers
            (r"(?i)(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", "${1}[REDACTED:BEARER]"),
            // Private keys
            (
                r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----",
                "[REDACTED:PRIVATE_KEY]",
            ),
            // Key/value pairs assigning secrets in logs or env dumps (skip already redacted tokens)
            (
                r#"(?i)((?:api[_-]?key|secret|token|password|passwd|auth[_-]?token)\s*[:=]\s*["']?)([^\s"',;}{\[][^\s"',;}{]{7,})"#,
                "${1}[REDACTED]",
            ),
        ];

        let builtin_rules = builtin_specs
            .iter()
            .filter_map(|(pat, rep)| {
                Regex::new(pat).ok().map(|regex| BuiltinRule {
                    regex,
                    replacement: rep,
                })
            })
            .collect();

        let custom_rules = custom_patterns
            .iter()
            .filter_map(|p| Regex::new(p).ok())
            .collect();

        Self {
            builtin_rules,
            custom_rules: RwLock::new(custom_rules),
            enabled: RwLock::new(enabled),
        }
    }

    pub fn update_config(&self, enabled: bool, custom_patterns: &[String]) {
        if let Ok(mut e) = self.enabled.write() {
            *e = enabled;
        }
        let compiled: Vec<Regex> = custom_patterns
            .iter()
            .filter_map(|p| Regex::new(p).ok())
            .collect();
        if let Ok(mut rules) = self.custom_rules.write() {
            *rules = compiled;
        }
    }

    pub fn redact_str(&self, input: &str) -> String {
        if input.is_empty() {
            return String::new();
        }
        let is_enabled = self.enabled.read().map(|g| *g).unwrap_or(true);
        if !is_enabled {
            return input.to_string();
        }

        let mut out = input.to_string();
        for rule in &self.builtin_rules {
            if rule.regex.is_match(&out) {
                out = rule.regex.replace_all(&out, rule.replacement).into_owned();
            }
        }
        if let Ok(custom) = self.custom_rules.read() {
            for re in custom.iter() {
                if re.is_match(&out) {
                    out = re.replace_all(&out, REDACTED).into_owned();
                }
            }
        }
        out
    }

    pub fn redact_json(&self, value: &Value) -> Value {
        let is_enabled = self.enabled.read().map(|g| *g).unwrap_or(true);
        if !is_enabled {
            return value.clone();
        }
        match value {
            Value::String(s) => Value::String(self.redact_str(s)),
            Value::Array(arr) => Value::Array(arr.iter().map(|v| self.redact_json(v)).collect()),
            Value::Object(map) => {
                let mut next = serde_json::Map::with_capacity(map.len());
                for (k, v) in map {
                    let lower = k.to_ascii_lowercase();
                    if (lower.contains("secret")
                        || lower.contains("api_key")
                        || lower.contains("apikey")
                        || lower.contains("password")
                        || lower == "authorization")
                        && v.is_string()
                    {
                        next.insert(k.clone(), Value::String(REDACTED.to_string()));
                    } else {
                        next.insert(k.clone(), self.redact_json(v));
                    }
                }
                Value::Object(next)
            }
            other => other.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn redacts_common_provider_secrets() {
        let redactor = SecretRedactor::new(true, &[]);
        let sample = "ANTHROPIC_API_KEY=sk-ant-api03-abcdef1234567890xyz Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc.def ghp_1234567890abcdefghij123456";
        let clean = redactor.redact_str(sample);
        assert!(!clean.contains("sk-ant-api03"));
        assert!(!clean.contains("eyJhbGciOiJIUzI1NiJ9"));
        assert!(!clean.contains("ghp_1234567890"));
        assert!(clean.contains("[REDACTED:ANTHROPIC_KEY]"));
        assert!(clean.contains("[REDACTED:BEARER]"));
        assert!(clean.contains("[REDACTED:GITHUB_TOKEN]"));
    }

    #[test]
    fn redacts_json_fields_and_custom_patterns() {
        let redactor = SecretRedactor::new(true, &[r"CORP-[0-9]{6}".to_string()]);
        let val = json!({
            "api_key": "super-secret-value",
            "note": "using CORP-987654 for staging"
        });
        let redacted = redactor.redact_json(&val);
        assert_eq!(redacted["api_key"], "[REDACTED]");
        assert_eq!(redacted["note"], "using [REDACTED] for staging");
    }
}
