use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use chrono::Utc;
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use uuid::Uuid;

use crate::error::{NexusError, NexusResult};
use crate::event_engine::{EventBus, NexusEvent};
use crate::models::TerminalInfo;

const MAX_SCROLLBACK_BYTES: usize = 256 * 1024;

struct ActiveTerminal {
    info: TerminalInfo,
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn portable_pty::ChildKiller + Send + Sync>,
    buffer: Arc<Mutex<String>>,
}

pub struct TerminalManager {
    events: Arc<EventBus>,
    sessions: Arc<Mutex<HashMap<String, ActiveTerminal>>>,
}

impl TerminalManager {
    pub fn new(events: Arc<EventBus>) -> Self {
        Self {
            events,
            sessions: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn create_terminal(
        &self,
        cwd: PathBuf,
        shell_override: Option<String>,
        args: Vec<String>,
        title: Option<String>,
        workspace_id: Option<String>,
        task_id: Option<String>,
        worktree_id: Option<String>,
        cols: u16,
        rows: u16,
    ) -> NexusResult<TerminalInfo> {
        if !cwd.exists() {
            return Err(NexusError::Terminal(format!(
                "terminal working directory does not exist: {}",
                cwd.display()
            )));
        }

        let shell = shell_override
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(default_system_shell);

        let pty_system = native_pty_system();
        let size = PtySize {
            rows: rows.max(8),
            cols: cols.max(20),
            pixel_width: 0,
            pixel_height: 0,
        };
        let pair = pty_system
            .openpty(size)
            .map_err(|e| NexusError::Terminal(format!("failed to open PTY: {e}")))?;

        #[cfg(windows)]
        let mut cmd = {
            let lower = shell.to_ascii_lowercase();
            if lower.ends_with(".cmd") || lower.ends_with(".bat") {
                let mut c = CommandBuilder::new("cmd.exe");
                c.arg("/C");
                c.arg(&shell);
                for a in &args {
                    c.arg(a);
                }
                c
            } else {
                let mut c = CommandBuilder::new(&shell);
                for a in &args {
                    c.arg(a);
                }
                c
            }
        };
        #[cfg(not(windows))]
        let mut cmd = {
            let mut c = CommandBuilder::new(&shell);
            for a in &args {
                c.arg(a);
            }
            c
        };
        cmd.cwd(&cwd);
        cmd.env("TERM", "xterm-256color");

        let mut child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| NexusError::Terminal(format!("failed to spawn '{shell}' in PTY: {e}")))?;
        let killer = child.clone_killer();

        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| NexusError::Terminal(format!("failed to clone PTY reader: {e}")))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| NexusError::Terminal(format!("failed to acquire PTY writer: {e}")))?;

        drop(pair.slave);

        let id = Uuid::new_v4().to_string();
        let info = TerminalInfo {
            id: id.clone(),
            title: title.unwrap_or_else(|| {
                cwd.file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("terminal")
                    .to_string()
            }),
            cwd: cwd.to_string_lossy().to_string(),
            shell: shell.clone(),
            workspace_id,
            task_id,
            worktree_id,
            cols: size.cols,
            rows: size.rows,
            running: true,
            created_at: Utc::now(),
        };

        let buffer = Arc::new(Mutex::new(String::new()));
        let term = ActiveTerminal {
            info: info.clone(),
            master: pair.master,
            writer,
            killer,
            buffer: Arc::clone(&buffer),
        };

        {
            let mut map = self
                .sessions
                .lock()
                .map_err(|_| NexusError::Terminal("terminal registry poisoned".into()))?;
            map.insert(id.clone(), term);
        }

        // Background PTY reader thread
        let events = Arc::clone(&self.events);
        let sessions_ref = Arc::clone(&self.sessions);
        let term_id = id.clone();
        std::thread::Builder::new()
            .name(format!("nexus-pty-{}", &term_id[..8]))
            .spawn(move || {
                let mut chunk = [0u8; 4096];
                // Bytes of a multi-byte UTF-8 character split across two reads.
                let mut carry: Vec<u8> = Vec::with_capacity(4);
                loop {
                    match reader.read(&mut chunk) {
                        Ok(0) => break,
                        Ok(n) => {
                            carry.extend_from_slice(&chunk[..n]);
                            let text = decode_utf8_prefix(&mut carry);
                            if text.is_empty() {
                                continue;
                            }
                            if let Ok(mut buf) = buffer.lock() {
                                buf.push_str(&text);
                                if buf.len() > MAX_SCROLLBACK_BYTES {
                                    let drain_to = buf.len() - MAX_SCROLLBACK_BYTES;
                                    // Ensure UTF-8 char boundary
                                    let mut cut = drain_to;
                                    while !buf.is_char_boundary(cut) && cut < buf.len() {
                                        cut += 1;
                                    }
                                    buf.drain(..cut);
                                }
                            }
                            events.publish(NexusEvent::TerminalOutput {
                                terminal_id: term_id.clone(),
                                data: text,
                                timestamp: Utc::now(),
                            });
                        }
                        Err(_) => break,
                    }
                }

                let exit_code = child.wait().ok().map(|s| s.exit_code() as i32);
                if let Ok(mut map) = sessions_ref.lock() {
                    if let Some(t) = map.get_mut(&term_id) {
                        t.info.running = false;
                    }
                }
                events.publish(NexusEvent::TerminalExited {
                    terminal_id: term_id,
                    exit_code,
                    timestamp: Utc::now(),
                });
            })
            .map_err(|e| NexusError::Terminal(format!("failed to spawn PTY reader thread: {e}")))?;

        Ok(info)
    }

    pub fn write_input(&self, terminal_id: &str, data: &str) -> NexusResult<()> {
        let mut map = self
            .sessions
            .lock()
            .map_err(|_| NexusError::Terminal("terminal registry poisoned".into()))?;
        let term = map
            .get_mut(terminal_id)
            .ok_or_else(|| NexusError::NotFound(format!("terminal {terminal_id}")))?;
        term.writer.write_all(data.as_bytes())?;
        term.writer.flush()?;
        Ok(())
    }

    pub fn resize(&self, terminal_id: &str, cols: u16, rows: u16) -> NexusResult<()> {
        let mut map = self
            .sessions
            .lock()
            .map_err(|_| NexusError::Terminal("terminal registry poisoned".into()))?;
        let term = map
            .get_mut(terminal_id)
            .ok_or_else(|| NexusError::NotFound(format!("terminal {terminal_id}")))?;
        let size = PtySize {
            rows: rows.max(4),
            cols: cols.max(10),
            pixel_width: 0,
            pixel_height: 0,
        };
        term.master
            .resize(size)
            .map_err(|e| NexusError::Terminal(format!("failed to resize PTY: {e}")))?;
        term.info.cols = size.cols;
        term.info.rows = size.rows;
        Ok(())
    }

    pub fn close_terminal(&self, terminal_id: &str) -> NexusResult<()> {
        let mut map = self
            .sessions
            .lock()
            .map_err(|_| NexusError::Terminal("terminal registry poisoned".into()))?;
        if let Some(mut term) = map.remove(terminal_id) {
            let _ = term.killer.kill();
        }
        Ok(())
    }

    pub fn close_all(&self) {
        if let Ok(mut map) = self.sessions.lock() {
            for (_, mut term) in map.drain() {
                let _ = term.killer.kill();
            }
        }
    }

    pub fn list_terminals(&self) -> NexusResult<Vec<TerminalInfo>> {
        let map = self
            .sessions
            .lock()
            .map_err(|_| NexusError::Terminal("terminal registry poisoned".into()))?;
        let mut list: Vec<TerminalInfo> = map.values().map(|t| t.info.clone()).collect();
        list.sort_by_key(|t| t.created_at);
        Ok(list)
    }

    pub fn get_scrollback(&self, terminal_id: &str) -> NexusResult<String> {
        let map = self
            .sessions
            .lock()
            .map_err(|_| NexusError::Terminal("terminal registry poisoned".into()))?;
        let term = map
            .get(terminal_id)
            .ok_or_else(|| NexusError::NotFound(format!("terminal {terminal_id}")))?;
        let buf = term
            .buffer
            .lock()
            .map_err(|_| NexusError::Terminal("scrollback buffer poisoned".into()))?;
        Ok(buf.clone())
    }
}

/// Decodes the longest valid UTF-8 prefix of `buf` and removes it, leaving an incomplete trailing
/// character (at most 3 bytes) in `buf` for the next read. PTY reads are cut at arbitrary byte
/// offsets, so decoding each read on its own turns a split `é` or `❯` into U+FFFD.
fn decode_utf8_prefix(buf: &mut Vec<u8>) -> String {
    match std::str::from_utf8(buf) {
        Ok(s) => {
            let text = s.to_owned();
            buf.clear();
            text
        }
        // `error_len() == None`: the input ends in the middle of a character; keep those bytes.
        Err(e) if e.error_len().is_none() => {
            let valid = e.valid_up_to();
            let text = String::from_utf8_lossy(&buf[..valid]).into_owned();
            buf.drain(..valid);
            text
        }
        // Genuinely invalid bytes: replace them rather than stall the stream.
        Err(_) => {
            let text = String::from_utf8_lossy(buf).into_owned();
            buf.clear();
            text
        }
    }
}

pub fn default_system_shell() -> String {
    #[cfg(windows)]
    {
        if which::which("pwsh").is_ok() {
            "pwsh.exe".to_string()
        } else if which::which("powershell").is_ok() {
            "powershell.exe".to_string()
        } else {
            "cmd.exe".to_string()
        }
    }
    #[cfg(not(windows))]
    {
        std::env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::permission_engine::SecretRedactor;
    use crate::persistence::Database;

    #[test]
    fn utf8_split_across_reads_is_reassembled() {
        let text = "a\u{00e9}\u{276f}b"; // a é ❯ b
        let mut carry = Vec::new();
        let mut out = String::new();
        // Feed one byte at a time, the worst possible split.
        for b in text.as_bytes() {
            carry.push(*b);
            out.push_str(&decode_utf8_prefix(&mut carry));
        }
        assert_eq!(out, text);
        assert!(carry.is_empty());
    }

    #[tokio::test]
    async fn pty_spawns_runs_command_and_captures_output() {
        let db = Database::open_in_memory().unwrap();
        let redactor = Arc::new(SecretRedactor::new(true, &[]));
        let events = Arc::new(EventBus::new(db, redactor));
        let mut rx = events.subscribe();
        let tm = TerminalManager::new(events);

        let cwd = std::env::current_dir().unwrap();
        #[cfg(windows)]
        let (shell, args) = (
            Some("cmd.exe".to_string()),
            vec!["/C".to_string(), "echo NEXUS_PTY_OK".to_string()],
        );
        #[cfg(not(windows))]
        let (shell, args) = (
            Some("/bin/sh".to_string()),
            vec!["-c".to_string(), "echo NEXUS_PTY_OK".to_string()],
        );

        let info = tm
            .create_terminal(cwd, shell, args, Some("test-pty".into()), None, None, None, 80, 24)
            .unwrap();

        let mut collected = String::new();
        let found = tokio::time::timeout(std::time::Duration::from_secs(5), async {
            while let Ok(ev) = rx.recv().await {
                match ev {
                    NexusEvent::TerminalOutput {
                        terminal_id, data, ..
                    } if terminal_id == info.id => {
                        collected.push_str(&data);
                        if collected.contains("NEXUS_PTY_OK") {
                            return true;
                        }
                    }
                    NexusEvent::TerminalExited { terminal_id, .. } if terminal_id == info.id => {
                        return collected.contains("NEXUS_PTY_OK");
                    }
                    _ => {}
                }
            }
            false
        })
        .await
        .unwrap_or(false);

        tm.close_terminal(&info.id).unwrap();
        assert!(found, "PTY output did not contain NEXUS_PTY_OK: {collected:?}");
    }
}
