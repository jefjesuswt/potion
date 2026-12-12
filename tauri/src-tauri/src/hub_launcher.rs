//! Local hub lifecycle for the dev shell (`docs/features/servicios-locales.md`).
//! Same rules as `gpui/src/services/hub_launcher.rs` (kept separate for the same reason as
//! `launch.rs`: `gpui/` is frozen and too heavy to pull into this shell). `hubCommand` from config, else a
//! `potion-hub` next to the binary or in PATH; detached with the user's login shell.
use std::fs::{self, OpenOptions};
use std::io;
use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const CONNECT_TIMEOUT: Duration = Duration::from_millis(250);
const POLL_INTERVAL: Duration = Duration::from_millis(50);

/// Parses `hubCommand: <cmd>` from a `config.yaml` string (quotes and inline comments).
pub fn parse_hub_command(yaml: &str) -> Option<String> {
    for line in yaml.lines() {
        let Some(rest) = line.trim_end().strip_prefix("hubCommand:") else {
            continue;
        };
        let value = rest.trim();
        let parsed = if let Some(inner) = value.strip_prefix('"') {
            parse_quoted(inner, '"')?
        } else if let Some(inner) = value.strip_prefix('\'') {
            parse_quoted(inner, '\'')?
        } else {
            value.split(" #").next().unwrap_or("").trim().to_string()
        };
        if !parsed.trim().is_empty() {
            return Some(parsed.trim().to_string());
        }
    }
    None
}

fn parse_quoted(s: &str, quote: char) -> Option<String> {
    let mut out = String::new();
    let mut chars = s.chars();
    while let Some(ch) = chars.next() {
        if ch == '\\' {
            out.push(chars.next()?);
        } else if ch == quote {
            return Some(out);
        } else {
            out.push(ch);
        }
    }
    None
}

pub fn read_hub_command(config: &Path) -> Option<String> {
    parse_hub_command(&fs::read_to_string(config).ok()?)
}

/// `hubCommand`, then `potion-hub` next to the executable, then one in PATH.
pub fn resolve_hub_command(config: &Path, exe: &Path) -> Option<String> {
    if let Some(cmd) = read_hub_command(config) {
        return Some(cmd);
    }
    if let Some(dir) = exe.parent() {
        let beside = dir.join("potion-hub");
        if beside.is_file() {
            return Some(format!("\"{}\"", beside.display()));
        }
    }
    let found = Command::new("sh")
        .arg("-c")
        .arg("command -v potion-hub")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    found.then(|| "potion-hub".to_string())
}

pub fn is_hub_up(port: u16) -> bool {
    TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), CONNECT_TIMEOUT).is_ok()
}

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

/// Detached (`setsid`) with no tty, appending to `<home>/logs/hub.log`, so it outlives the app.
pub fn spawn_hub(cmd: &str, potion_home: &Path) -> io::Result<()> {
    let shell = std::env::var("SHELL").ok();
    let (program, args) = match shell.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(sh) => (sh.to_string(), vec!["-l".to_string(), "-i".to_string(), "-c".to_string(), cmd.to_string()]),
        None => ("sh".to_string(), vec!["-c".to_string(), cmd.to_string()]),
    };
    let log_path = potion_home.join("logs").join("hub.log");
    if let Some(parent) = log_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let stdout = OpenOptions::new().create(true).append(true).open(&log_path)?;
    let stderr = stdout.try_clone()?;
    let mut command = Command::new(program);
    command
        .args(args)
        .env("POTION_HOME", potion_home)
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr));
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // SAFETY: setsid is async-signal-safe and touches no parent memory.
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
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

pub fn hub_port_from_url(web_url: &str) -> Option<u16> {
    url::Url::parse(web_url).ok().and_then(|u| u.port())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hub_command_quotes_and_comments() {
        assert_eq!(parse_hub_command("port: 7317\n"), None);
        assert_eq!(
            parse_hub_command("hubCommand: \"bun /x/hub/src/main.ts\"\n").as_deref(),
            Some("bun /x/hub/src/main.ts")
        );
        assert_eq!(
            parse_hub_command("hubCommand: bun hub.ts # dev\n").as_deref(),
            Some("bun hub.ts")
        );
    }

    #[test]
    fn nested_hub_command_does_not_win() {
        assert_eq!(parse_hub_command("server:\n  hubCommand: nope\n"), None);
    }
}
