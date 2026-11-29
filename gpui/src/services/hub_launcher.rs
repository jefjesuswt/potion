//! Local hub lifecycle helpers (`docs/features/servicios-locales.md`).
//! Pure parsing, URL checks and command construction live separate from process/network effects.
use std::fs::{self, OpenOptions};
use std::io;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const CONNECT_TIMEOUT: Duration = Duration::from_millis(250);
const POLL_INTERVAL: Duration = Duration::from_millis(50);

/// Pure specification of the detached command used to start the local hub.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HubLaunchSpec {
    pub program: String,
    pub args: Vec<String>,
    pub potion_home: PathBuf,
    pub log_path: PathBuf,
}

/// Parses `hubCommand: <cmd>` from a `config.yaml` string, supporting single/double quotes and comments.
pub fn parse_hub_command(yaml: &str) -> Option<String> {
    for line in yaml.lines() {
        let trimmed = line.trim();
        let Some(rest) = trimmed.strip_prefix("hubCommand:") else {
            continue;
        };
        let val = rest.trim();
        let parsed = if let Some(inner) = val.strip_prefix('"') {
            parse_double_quoted(inner)?
        } else if let Some(inner) = val.strip_prefix('\'') {
            parse_single_quoted(inner)?
        } else {
            strip_inline_comment(val).to_string()
        };
        let clean = parsed.trim();
        if !clean.is_empty() {
            return Some(clean.to_string());
        }
    }
    None
}

fn parse_double_quoted(s: &str) -> Option<String> {
    let mut out = String::new();
    let mut chars = s.chars();
    while let Some(ch) = chars.next() {
        match ch {
            '\\' => out.push(chars.next()?),
            '"' => return Some(out),
            _ => out.push(ch),
        }
    }
    None
}

fn parse_single_quoted(s: &str) -> Option<String> {
    let mut out = String::new();
    let mut chars = s.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\'' {
            if chars.peek() == Some(&'\'') {
                chars.next();
                out.push('\'');
            } else {
                return Some(out);
            }
        } else {
            out.push(ch);
        }
    }
    None
}

fn strip_inline_comment(val: &str) -> &str {
    if val.starts_with('#') {
        return "";
    }
    for (idx, _) in val.match_indices('#') {
        if val[..idx].chars().next_back().is_some_and(char::is_whitespace) {
            return val[..idx].trim_end();
        }
    }
    val
}

/// Reads `hubCommand` from `<POTION_HOME>/config.yaml`.
pub fn read_hub_command(config_path: &Path) -> Option<String> {
    let text = fs::read_to_string(config_path).ok()?;
    parse_hub_command(&text)
}

/// Extracts `(host, port)` from a WebSocket or HTTP URL (e.g. `ws://127.0.0.1:7317/ws`).
pub fn parse_ws_host_port(url: &str) -> (String, Option<u16>) {
    let after_scheme = url
        .split_once("://")
        .map_or(url, |(_, rest)| rest);
    let authority = after_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("");
    let host_port = authority
        .rsplit_once('@')
        .map_or(authority, |(_, hp)| hp);

    if let Some(rest) = host_port.strip_prefix('[') {
        if let Some((host, tail)) = rest.split_once(']') {
            let port = tail.strip_prefix(':').and_then(|p| p.parse::<u16>().ok());
            return (host.to_string(), port);
        }
    }
    match host_port.rsplit_once(':') {
        Some((host, port_str)) if !port_str.is_empty() => {
            (host.to_string(), port_str.parse::<u16>().ok())
        }
        _ => (host_port.to_string(), None),
    }
}

/// True when `url` points to this machine (`127.0.0.1`, `localhost`, or `::1`).
pub fn is_local_hub_url(url: &str) -> bool {
    let (host, _) = parse_ws_host_port(url);
    matches!(host.to_ascii_lowercase().as_str(), "127.0.0.1" | "localhost" | "::1")
}

/// Extracts the explicit port from a hub URL, if present.
pub fn hub_port_from_url(url: &str) -> Option<u16> {
    parse_ws_host_port(url).1
}

/// Pure startup decision: launch the local hub only when not invoked with explicit `--url`/`--token`,
/// the target is a local hub, it is currently down, and `hubCommand` is configured.
pub fn should_launch_hub(
    is_explicit_url: bool,
    endpoint_url: Option<&str>,
    hub_up: bool,
    hub_command: Option<&str>,
) -> bool {
    if is_explicit_url || hub_up {
        return false;
    }
    let Some(url) = endpoint_url else {
        return false;
    };
    if !is_local_hub_url(url) {
        return false;
    }
    hub_command.is_some_and(|c| !c.trim().is_empty())
}

/// Pure builder for the launch specification (+ `<POTION_HOME>/logs/hub.log`).
/// With the user's `$SHELL` it runs `$SHELL -l -i -c <cmd>`: an app launched from the desktop doesn't get the
/// PATH set in the shell rc files (bun, claude, podman...), and the hub needs it. Without `$SHELL`, `sh -c <cmd>`.
pub fn build_hub_launch_spec(cmd: &str, potion_home: &Path, shell: Option<&str>) -> HubLaunchSpec {
    let (program, mut args) = match shell.map(str::trim).filter(|s| !s.is_empty()) {
        Some(sh) => (sh.to_string(), vec!["-l".to_string(), "-i".to_string()]),
        None => ("sh".to_string(), Vec::new()),
    };
    args.extend(["-c".to_string(), cmd.to_string()]);
    HubLaunchSpec {
        program,
        args,
        potion_home: potion_home.to_path_buf(),
        log_path: potion_home.join("logs").join("hub.log"),
    }
}

/// Constructs the `Command` from a [`HubLaunchSpec`] without spawning it.
pub fn build_hub_command(spec: &HubLaunchSpec) -> Command {
    let mut command = Command::new(&spec.program);
    command.args(&spec.args);
    command.env("POTION_HOME", &spec.potion_home);
    command
}

/// Returns `true` if a TCP service accepts connections on `127.0.0.1:port` within a short timeout.
pub fn is_hub_up(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, CONNECT_TIMEOUT).is_ok()
}

/// Polls until `127.0.0.1:port` stops accepting connections or `timeout` elapses.
pub fn wait_port_free(port: u16, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    loop {
        if !is_hub_up(port) {
            return true;
        }
        if Instant::now() >= deadline {
            return false;
        }
        std::thread::sleep(POLL_INTERVAL);
    }
}

/// Polls until `127.0.0.1:port` accepts connections or `timeout` elapses (the hub takes a moment to listen).
pub fn wait_hub_up(port: u16, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    loop {
        if is_hub_up(port) {
            return true;
        }
        if Instant::now() >= deadline {
            return false;
        }
        std::thread::sleep(POLL_INTERVAL);
    }
}

/// Spawns `sh -c <cmd>` detached in its own process group so it outlives the desktop app.
/// Appends stdout/stderr to `<POTION_HOME>/logs/hub.log`, passes `POTION_HOME`, and does not wait.
pub fn spawn_hub(cmd: &str, potion_home: &Path) -> io::Result<()> {
    let shell = std::env::var("SHELL").ok();
    let spec = build_hub_launch_spec(cmd, potion_home, shell.as_deref());
    if let Some(parent) = spec.log_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let stdout_file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&spec.log_path)?;
    let stderr_file = stdout_file.try_clone()?;

    let mut command = build_hub_command(&spec);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout_file))
        .stderr(Stdio::from(stderr_file));

    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // Its own session, with no controlling terminal: it outlives the app, and an interactive shell
        // can't grab the tty Hyprland was started from (it would get stopped by SIGTTOU/SIGTTIN).
        // SAFETY: setsid is async-signal-safe and touches no memory of the parent.
        unsafe {
            command.pre_exec(|| {
                if libc::setsid() == -1 {
                    return Err(io::Error::last_os_error());
                }
                Ok(())
            });
        }
    }

    let mut child = command.spawn()?;
    // Reap it when it exits (Stop/Restart) so it doesn't linger as a zombie while the app stays open.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}
