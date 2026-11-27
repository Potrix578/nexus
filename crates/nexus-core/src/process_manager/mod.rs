pub mod ports;

use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;

use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{mpsc, Mutex};

use crate::error::{NexusError, NexusResult};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone)]
pub struct ProcessSpawnSpec {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub env: HashMap<String, String>,
    pub clear_sensitive_env: bool,
}

#[derive(Debug, Clone)]
pub enum ProcessOutput {
    StdoutLine(String),
    StderrLine(String),
    Exited(Option<i32>),
}

#[cfg(windows)]
struct JobObjectGuard {
    handle: isize,
}

#[cfg(windows)]
impl JobObjectGuard {
    fn attach(process_handle: *mut std::ffi::c_void) -> Option<Self> {
        use std::mem::{size_of, zeroed};
        use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
        use windows_sys::Win32::System::JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
            SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        };

        unsafe {
            let job: HANDLE = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return None;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const std::ffi::c_void,
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 {
                CloseHandle(job);
                return None;
            }
            if AssignProcessToJobObject(job, process_handle as HANDLE) == 0 {
                CloseHandle(job);
                return None;
            }
            Some(Self {
                handle: job as isize,
            })
        }
    }

    fn terminate_tree(&self) {
        use windows_sys::Win32::Foundation::HANDLE;
        use windows_sys::Win32::System::JobObjects::TerminateJobObject;
        if self.handle != 0 {
            unsafe {
                let _ = TerminateJobObject(self.handle as HANDLE, 1);
            }
        }
    }
}

#[cfg(windows)]
impl Drop for JobObjectGuard {
    fn drop(&mut self) {
        use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
        if self.handle != 0 {
            unsafe {
                let _ = CloseHandle(self.handle as HANDLE);
            }
        }
    }
}

pub struct ManagedProcessHandle {
    pub pid: Option<u32>,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    kill_tx: Mutex<Option<tokio::sync::oneshot::Sender<()>>>,
}

impl ManagedProcessHandle {
    pub async fn write_line(&self, line: &str) -> NexusResult<()> {
        let mut guard = self.stdin.lock().await;
        let stdin = guard
            .as_mut()
            .ok_or_else(|| NexusError::Process("process stdin is closed".to_string()))?;
        stdin.write_all(line.as_bytes()).await?;
        if !line.ends_with('\n') {
            stdin.write_all(b"\n").await?;
        }
        stdin.flush().await?;
        Ok(())
    }

    pub async fn close_stdin(&self) {
        let mut guard = self.stdin.lock().await;
        if let Some(mut stdin) = guard.take() {
            let _ = stdin.shutdown().await;
        }
    }

    pub async fn terminate(&self) {
        let mut guard = self.kill_tx.lock().await;
        if let Some(tx) = guard.take() {
            let _ = tx.send(());
        }
    }
}

pub struct ProcessManager {
    active: Arc<Mutex<HashMap<String, Arc<ManagedProcessHandle>>>>,
}

impl Default for ProcessManager {
    fn default() -> Self {
        Self::new()
    }
}

impl ProcessManager {
    pub fn new() -> Self {
        Self {
            active: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn spawn_piped(
        &self,
        process_id: String,
        spec: ProcessSpawnSpec,
    ) -> NexusResult<(Arc<ManagedProcessHandle>, mpsc::Receiver<ProcessOutput>)> {
        if !spec.cwd.exists() {
            return Err(NexusError::Process(format!(
                "working directory does not exist: {}",
                spec.cwd.display()
            )));
        }

        let mut cmd = build_safe_command(&spec);
        cmd.current_dir(&spec.cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        if spec.clear_sensitive_env {
            // Preserve essential OS runtime variables while stripping common leaked tokens
            // unless explicitly passed in spec.env.
            for (k, _) in std::env::vars() {
                let upper = k.to_ascii_uppercase();
                if (upper.contains("AWS_SECRET")
                    || upper.contains("GITHUB_TOKEN")
                    || upper.contains("GH_TOKEN")
                    || upper.contains("NPM_TOKEN"))
                    && !spec.env.contains_key(&k)
                {
                    cmd.env_remove(&k);
                }
            }
        }
        for (k, v) in &spec.env {
            cmd.env(k, v);
        }

        let mut child: Child = cmd.spawn().map_err(|e| {
            NexusError::Process(format!(
                "failed to spawn '{}': {e}",
                spec.program.display()
            ))
        })?;

        let pid = child.id();

        #[cfg(windows)]
        let job_guard = child.raw_handle().and_then(JobObjectGuard::attach);

        let stdin = child.stdin.take();
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let (out_tx, out_rx) = mpsc::channel::<ProcessOutput>(512);
        let (kill_tx, mut kill_rx) = tokio::sync::oneshot::channel::<()>();

        let handle = Arc::new(ManagedProcessHandle {
            pid,
            stdin: Arc::new(Mutex::new(stdin)),
            kill_tx: Mutex::new(Some(kill_tx)),
        });

        {
            let mut map = self.active.lock().await;
            map.insert(process_id.clone(), Arc::clone(&handle));
        }

        // Spawn stdout reader
        let tx_out = out_tx.clone();
        let stdout_task = tokio::spawn(async move {
            if let Some(stream) = stdout {
                let mut reader = BufReader::new(stream).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    if tx_out.send(ProcessOutput::StdoutLine(line)).await.is_err() {
                        break;
                    }
                }
            }
        });

        // Spawn stderr reader
        let tx_err = out_tx.clone();
        let stderr_task = tokio::spawn(async move {
            if let Some(stream) = stderr {
                let mut reader = BufReader::new(stream).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    if tx_err.send(ProcessOutput::StderrLine(line)).await.is_err() {
                        break;
                    }
                }
            }
        });

        // Spawn lifecycle supervisor
        let active_ref = Arc::clone(&self.active);
        let proc_key = process_id.clone();
        tokio::spawn(async move {
            let exit_code = tokio::select! {
                status_res = child.wait() => {
                    status_res.ok().and_then(|s| s.code())
                }
                _ = &mut kill_rx => {
                    #[cfg(windows)]
                    if let Some(ref job) = job_guard {
                        job.terminate_tree();
                    }
                    let _ = child.start_kill();
                    let _ = child.wait().await;
                    None
                }
            };

            let _ = stdout_task.await;
            let _ = stderr_task.await;
            let _ = out_tx.send(ProcessOutput::Exited(exit_code)).await;

            #[cfg(windows)]
            drop(job_guard);

            let mut map = active_ref.lock().await;
            map.remove(&proc_key);
        });

        Ok((handle, out_rx))
    }

    pub async fn terminate_all(&self) {
        let handles: Vec<Arc<ManagedProcessHandle>> = {
            let map = self.active.lock().await;
            map.values().cloned().collect()
        };
        for h in handles {
            h.terminate().await;
        }
    }
}

/// Builds a `Command` without shell string interpolation. On Windows, `.cmd`/`.bat` shims
/// (such as npm-installed agent CLIs) require `cmd.exe /D /S /C` with explicit argv elements.
fn build_safe_command(spec: &ProcessSpawnSpec) -> Command {
    #[cfg(windows)]
    {
        let ext = spec
            .program
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if ext == "cmd" || ext == "bat" {
            let mut cmd = Command::new("cmd.exe");
            cmd.arg("/D").arg("/C").arg(&spec.program);
            cmd.args(&spec.args);
            cmd.creation_flags(CREATE_NO_WINDOW);
            return cmd;
        }
        let mut cmd = Command::new(&spec.program);
        cmd.args(&spec.args);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }

    #[cfg(not(windows))]
    {
        let mut cmd = Command::new(&spec.program);
        cmd.args(&spec.args);
        cmd
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn spawns_streams_and_terminates_real_process() {
        let pm = ProcessManager::new();
        let cwd = std::env::current_dir().unwrap();

        #[cfg(windows)]
        let (program, args) = (
            which::which("node").expect("node available"),
            vec![
                "-e".to_string(),
                "console.log('hello-nexus'); console.error('err-nexus');".to_string(),
            ],
        );
        #[cfg(not(windows))]
        let (program, args) = (
            PathBuf::from("sh"),
            vec![
                "-c".to_string(),
                "echo hello-nexus; echo err-nexus >&2".to_string(),
            ],
        );

        let (_handle, mut rx) = pm
            .spawn_piped(
                "test-1".into(),
                ProcessSpawnSpec {
                    program,
                    args,
                    cwd,
                    env: HashMap::new(),
                    clear_sensitive_env: false,
                },
            )
            .await
            .unwrap();

        let mut got_stdout = false;
        let mut got_stderr = false;
        let mut exit_code = None;
        while let Some(ev) = rx.recv().await {
            match ev {
                ProcessOutput::StdoutLine(l) if l.contains("hello-nexus") => got_stdout = true,
                ProcessOutput::StderrLine(l) if l.contains("err-nexus") => got_stderr = true,
                ProcessOutput::Exited(code) => {
                    exit_code = code;
                    break;
                }
                _ => {}
            }
        }
        assert!(got_stdout);
        assert!(got_stderr);
        assert_eq!(exit_code, Some(0));
    }

    #[tokio::test]
    async fn terminates_long_running_process_cleanly() {
        let pm = ProcessManager::new();
        let cwd = std::env::current_dir().unwrap();

        #[cfg(windows)]
        let (program, args) = (
            which::which("node").expect("node available"),
            vec!["-e".to_string(), "setInterval(() => {}, 1000);".to_string()],
        );
        #[cfg(not(windows))]
        let (program, args) = (PathBuf::from("sleep"), vec!["60".to_string()]);

        let (handle, mut rx) = pm
            .spawn_piped(
                "test-kill".into(),
                ProcessSpawnSpec {
                    program,
                    args,
                    cwd,
                    env: HashMap::new(),
                    clear_sensitive_env: false,
                },
            )
            .await
            .unwrap();

        tokio::time::sleep(std::time::Duration::from_millis(120)).await;
        handle.terminate().await;

        let exited = tokio::time::timeout(std::time::Duration::from_secs(5), async {
            while let Some(ev) = rx.recv().await {
                if matches!(ev, ProcessOutput::Exited(_)) {
                    return true;
                }
            }
            false
        })
        .await
        .unwrap_or(false);
        assert!(exited);
    }
}
