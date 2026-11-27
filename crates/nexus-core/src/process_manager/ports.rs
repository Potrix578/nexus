use std::collections::{BTreeMap, HashMap};
use tokio::process::Command;

use crate::models::ListeningPortInfo;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const IGNORED_SYSTEM_PROCESSES: &[&str] = &[
    "system",
    "svchost.exe",
    "lsass.exe",
    "services.exe",
    "wininit.exe",
    "spoolsv.exe",
    "winlogon.exe",
    "msdtc.exe",
    "rpcnet.exe",
    "searchindexer.exe",
];

pub async fn scan_listening_ports() -> Vec<ListeningPortInfo> {
    #[cfg(windows)]
    {
        scan_windows_ports().await
    }
    #[cfg(not(windows))]
    {
        scan_unix_ports().await
    }
}

#[cfg(windows)]
async fn scan_windows_ports() -> Vec<ListeningPortInfo> {
    let mut netstat = Command::new("netstat");
    netstat.args(["-ano", "-p", "tcp"]);
    netstat.creation_flags(CREATE_NO_WINDOW);

    let mut tasklist = Command::new("tasklist");
    tasklist.args(["/FO", "CSV", "/NH"]);
    tasklist.creation_flags(CREATE_NO_WINDOW);

    let (ns_res, tl_res) = tokio::join!(netstat.output(), tasklist.output());
    let ns_out = match ns_res {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => return Vec::new(),
    };
    let tl_out = match tl_res {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).to_string(),
        _ => String::new(),
    };

    let pid_names = parse_windows_tasklist(&tl_out);
    parse_windows_netstat(&ns_out, &pid_names)
}

pub fn parse_windows_tasklist(csv_output: &str) -> HashMap<u32, String> {
    let mut map = HashMap::new();
    for line in csv_output.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || !trimmed.starts_with('"') {
            continue;
        }
        let mut fields = trimmed.split("\",\"");
        let Some(name_raw) = fields.next() else {
            continue;
        };
        let Some(pid_raw) = fields.next() else {
            continue;
        };
        let name = name_raw.trim_matches('"').to_string();
        if let Ok(pid) = pid_raw.trim_matches('"').parse::<u32>() {
            map.insert(pid, name);
        }
    }
    map
}

pub fn parse_windows_netstat(
    output: &str,
    pid_names: &HashMap<u32, String>,
) -> Vec<ListeningPortInfo> {
    let mut by_port: BTreeMap<u16, ListeningPortInfo> = BTreeMap::new();
    for line in output.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 5 {
            continue;
        }
        if !parts[0].eq_ignore_ascii_case("TCP") {
            continue;
        }
        if !parts[3].eq_ignore_ascii_case("LISTENING") {
            continue;
        }
        let local_addr = parts[1];
        let Ok(pid) = parts[4].parse::<u32>() else {
            continue;
        };
        let Some((host, port)) = split_host_port(local_addr) else {
            continue;
        };
        // Focus on developer/web ports: 80, 443, and 1024..=65535, excluding high ephemeral RPC ports unless recognized
        if port != 80 && port != 443 && !(1024..=49151).contains(&port) {
            continue;
        }
        let process_name = pid_names
            .get(&pid)
            .cloned()
            .unwrap_or_else(|| format!("pid:{pid}"));
        let lower_name = process_name.to_ascii_lowercase();
        if IGNORED_SYSTEM_PROCESSES.contains(&lower_name.as_str()) {
            continue;
        }

        let scheme = if port == 443 { "https" } else { "http" };
        let url = if port == 80 || port == 443 {
            format!("{scheme}://localhost")
        } else {
            format!("{scheme}://localhost:{port}")
        };

        by_port.entry(port).or_insert(ListeningPortInfo {
            port,
            address: host.to_string(),
            pid,
            process_name,
            url,
        });
    }
    by_port.into_values().collect()
}

fn split_host_port(addr: &str) -> Option<(&str, u16)> {
    let colon = addr.rfind(':')?;
    let host = &addr[..colon];
    let port = addr[colon + 1..].parse::<u16>().ok()?;
    Some((host, port))
}

#[cfg(not(windows))]
async fn scan_unix_ports() -> Vec<ListeningPortInfo> {
    let Ok(out) = Command::new("lsof")
        .args(["-iTCP", "-sTCP:LISTEN", "-nP"])
        .output()
        .await
    else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut by_port: BTreeMap<u16, ListeningPortInfo> = BTreeMap::new();
    for line in text.lines().skip(1) {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 9 {
            continue;
        }
        let process_name = parts[0].to_string();
        let Ok(pid) = parts[1].parse::<u32>() else {
            continue;
        };
        let addr = parts[8].trim_end_matches("(LISTEN)");
        let Some((host, port)) = split_host_port(addr) else {
            continue;
        };
        if port != 80 && port != 443 && !(1024..=49151).contains(&port) {
            continue;
        }
        let url = format!("http://localhost:{port}");
        by_port.entry(port).or_insert(ListeningPortInfo {
            port,
            address: host.to_string(),
            pid,
            process_name,
            url,
        });
    }
    by_port.into_values().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_windows_netstat_listening_ports() {
        let tasklist = "\"node.exe\",\"4242\",\"Console\",\"1\",\"64,000 K\"\n\"svchost.exe\",\"888\",\"Services\",\"0\",\"12,000 K\"\n";
        let netstat = "\
  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       888
  TCP    127.0.0.1:5173         0.0.0.0:0              LISTENING       4242
  TCP    [::1]:5173             [::]:0                 LISTENING       4242
  TCP    127.0.0.1:3000         0.0.0.0:0              LISTENING       4242
  TCP    127.0.0.1:5173         127.0.0.1:55210        ESTABLISHED     4242
  TCP    0.0.0.0:49664          0.0.0.0:0              LISTENING       888
";
        let names = parse_windows_tasklist(tasklist);
        let ports = parse_windows_netstat(netstat, &names);
        assert_eq!(ports.len(), 2);
        assert_eq!(ports[0].port, 3000);
        assert_eq!(ports[0].process_name, "node.exe");
        assert_eq!(ports[0].url, "http://localhost:3000");
        assert_eq!(ports[1].port, 5173);
    }
}
