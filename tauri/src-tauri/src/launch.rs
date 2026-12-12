//! Where the window points and which token it starts with (docs/web-migration.md §1.3).
//! Same CLI spelling as `potion-gpui` so the dev scripts and the user's habits carry over.
//!
//! This mirrors `gpui/src/launch.rs` on purpose: `gpui/` is frozen and depending on its crate
//! (GPUI, terminal, canvas…) from the Tauri shell would defeat the point of a minimal bridge.
//! The pure helpers are covered by the tests at the bottom.
use std::path::{Path, PathBuf};

use clap::Parser;
use url::Url;

/// The hub's default port (`docs/features/servicios-locales.md`).
pub const DEFAULT_PORT: u16 = 7317;
/// Compose/GPUI window size (`docs/features/gpui-shell.md`).
pub const WINDOW_WIDTH: f64 = 1280.0;
pub const WINDOW_HEIGHT: f64 = 820.0;

#[derive(Debug, Parser)]
#[command(name = "potion-tauri", about = "Potion desktop shell: the web UI served by the hub")]
pub struct Cli {
    /// `POTION_HOME` override (hub config and token live here).
    #[arg(long)]
    pub potion_home: Option<PathBuf>,
    /// Hub endpoint (`ws://host:port/ws`, `http://host:port` or `host:port`).
    #[arg(long)]
    pub url: Option<String>,
    /// Hub token for this run (not persisted).
    #[arg(long)]
    pub token: Option<String>,
    /// Write the `.desktop` entry (and icon) and exit; no window.
    #[arg(long)]
    pub install_desktop: bool,
    /// Remove the `.desktop` entry and icon and exit.
    #[arg(long)]
    pub uninstall_desktop: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LaunchTarget {
    pub home: PathBuf,
    /// Web origin the webview loads (`http://127.0.0.1:7317`).
    pub web_url: String,
    pub explicit_token: Option<String>,
    /// `--url` was passed (so the home's own token only applies if the port matches).
    pub explicit_url: bool,
}

/// `POTION_HOME`, or `~/.potion` (`resolve_potion_home` in `gpui/src/launch.rs`).
pub fn default_potion_home() -> PathBuf {
    std::env::var_os("POTION_HOME")
        .map(PathBuf::from)
        .or_else(|| dirs::home_dir().map(|h| h.join(".potion")))
        .unwrap_or_else(|| PathBuf::from("."))
}

/// Parses `port: <number>` from `config.yaml`, defaulting to 7317.
pub fn read_port(config_path: &Path) -> u16 {
    let Ok(text) = std::fs::read_to_string(config_path) else {
        return DEFAULT_PORT;
    };
    for line in text.lines() {
        // Solo la clave de nivel superior: `server:\n  port: 9999` no puede ganar.
        let Some(rest) = line.trim_end().strip_prefix("port:") else {
            continue;
        };
        let value = rest.split('#').next().unwrap_or("").trim();
        if let Ok(port) = value.parse::<u16>() {
            return port;
        }
    }
    DEFAULT_PORT
}

/// Reads `<home>/token` (the hub creates it on first run).
pub fn read_token(home: &Path) -> Option<String> {
    let raw = std::fs::read_to_string(home.join("token")).ok()?;
    let token = raw.trim().to_string();
    (!token.is_empty()).then_some(token)
}

/// Turns a hub endpoint into the web origin: `ws(s)` becomes `http(s)` and a `/ws` path is dropped.
pub fn web_url(raw: &str) -> Option<String> {
    let with_scheme = if raw.contains("://") {
        raw.trim().to_string()
    } else {
        format!("http://{}", raw.trim())
    };
    let parsed = Url::parse(&with_scheme).ok()?;
    let scheme = match parsed.scheme() {
        "ws" => "http",
        "wss" => "https",
        "http" | "https" => parsed.scheme(),
        _ => return None,
    };
    if parsed.host_str().is_none() {
        return None;
    }
    let mut origin = parsed.clone();
    origin.set_path("/");
    origin.set_query(None);
    origin.set_fragment(None);
    let port = origin
        .port()
        .map(|p| format!(":{p}"))
        .unwrap_or_default();
    Some(format!(
        "{scheme}://{}{port}",
        origin.host_str().unwrap_or_default()
    ))
}

/// Local bootstrap URL: the hub origin and (when present) the initial token travel in the
/// query of the `tauri://` page, so the web gets them even if user scripts run late.
pub fn bootstrap_url(hub: &str, token: &str, explicit: bool) -> Result<String, String> {
    let mut url = Url::parse("tauri://localhost/index.html").map_err(|e| e.to_string())?;
    url.query_pairs_mut()
        .append_pair("hub", hub)
        .append_pair("token", token)
        .append_pair("explicit", if explicit { "1" } else { "0" });
    Ok(url.to_string())
}

/// Token precedence: an explicit `--token`, then the local hub's own token file,
/// then a token paired for this origin (remote hubs). Deliberately pure and tested.
pub fn pick_token(
    explicit: Option<String>,
    local_home: Option<String>,
    stored: Option<String>,
) -> Option<String> {
    explicit.or(local_home).or(stored)
}

pub fn is_local(web_url: &str) -> bool {
    matches!(
        Url::parse(web_url).ok().and_then(|u| u.host_str().map(str::to_string)).as_deref(),
        Some("127.0.0.1" | "localhost" | "::1")
    )
}

/// Resolves the flags the same way for the window and for `--install-desktop`.
pub fn resolve_target(cli: &Cli) -> Result<LaunchTarget, String> {
    let home = cli
        .potion_home
        .clone()
        .unwrap_or_else(default_potion_home);
    let raw = match &cli.url {
        Some(url) => {
            let clean = url.trim();
            if clean.is_empty() {
                return Err("--url is empty".into());
            }
            clean.to_string()
        }
        None => format!(
            "http://127.0.0.1:{}",
            read_port(&home.join("config.yaml"))
        ),
    };
    let web_url = web_url(&raw).ok_or_else(|| format!("invalid --url: {raw}"))?;
    let explicit_token = cli.token.clone().filter(|t| !t.trim().is_empty());
    Ok(LaunchTarget {
        home,
        web_url,
        explicit_token,
        explicit_url: cli.url.is_some(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(argv: &[&str]) -> Cli {
        Cli::try_parse_from(argv).expect("valid cli")
    }

    #[test]
    fn ws_endpoint_becomes_http_origin() {
        assert_eq!(web_url("ws://127.0.0.1:7317/ws").as_deref(), Some("http://127.0.0.1:7317"));
        assert_eq!(web_url("wss://potion.example/ws").as_deref(), Some("https://potion.example"));
        assert_eq!(web_url("127.0.0.1:7419").as_deref(), Some("http://127.0.0.1:7419"));
        assert_eq!(web_url("http://localhost:5173/board?x=1").as_deref(), Some("http://localhost:5173"));
        assert_eq!(web_url("ftp://nope"), None);
    }

    #[test]
    fn reads_hub_port_and_defaults_to_7317() {
        let dir = tempfile::tempdir().unwrap();
        let config = dir.path().join("config.yaml");
        std::fs::write(&config, "port: 7420 # verify run\n").unwrap();
        assert_eq!(read_port(&config), 7420);
        assert_eq!(read_port(&dir.path().join("missing.yaml")), DEFAULT_PORT);
    }

    #[test]
    fn explicit_url_and_token_win() {
        let target = resolve_target(&args(&[
            "potion-tauri",
            "--potion-home",
            "/tmp/potion-home",
            "--url",
            "ws://192.168.1.2:7000/ws",
            "--token",
            "abc",
        ])).expect("valid target");
        assert_eq!(target.web_url, "http://192.168.1.2:7000");
        assert_eq!(target.explicit_token.as_deref(), Some("abc"));
        assert!(target.explicit_url);
        assert_eq!(target.home, PathBuf::from("/tmp/potion-home"));
    }

    #[test]
    fn defaults_to_local_hub_port() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("config.yaml"), "port: 7419\n").unwrap();
        let target = resolve_target(&args(&[
            "potion-tauri",
            "--potion-home",
            dir.path().to_str().unwrap(),
        ])).expect("valid target");
        assert_eq!(target.web_url, "http://127.0.0.1:7419");
        assert_eq!(target.explicit_token, None);
        assert!(!target.explicit_url);
        assert!(is_local(&target.web_url));
    }

    #[test]
    fn reads_token_file() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("token"), " secret \n").unwrap();
        assert_eq!(read_token(dir.path()).as_deref(), Some("secret"));
        std::fs::write(dir.path().join("token"), "  \n").unwrap();
        assert_eq!(read_token(dir.path()), None);
    }

    #[test]
    fn bootstrap_url_carries_hub_and_token() {
        let raw = bootstrap_url("http://192.168.0.2:7450", "abc", false).unwrap();
        let parsed = Url::parse(&raw).unwrap();
        let q: std::collections::HashMap<_, _> = parsed.query_pairs().into_owned().collect();
        assert_eq!(parsed.scheme(), "tauri");
        assert_eq!(q.get("hub").map(String::as_str), Some("http://192.168.0.2:7450"));
        assert_eq!(q.get("token").map(String::as_str), Some("abc"));
        assert_eq!(q.get("explicit").map(String::as_str), Some("0"));
        let raw = bootstrap_url("http://hub", "x", true).unwrap();
        let q: std::collections::HashMap<_, _> = Url::parse(&raw).unwrap().query_pairs().into_owned().collect();
        assert_eq!(q.get("explicit").map(String::as_str), Some("1"));
    }

    #[test]
    fn token_precedence_is_explicit_home_then_store() {
        assert_eq!(pick_token(Some("e".into()), Some("h".into()), Some("s".into())).as_deref(), Some("e"));
        assert_eq!(pick_token(None, Some("h".into()), Some("s".into())).as_deref(), Some("h"));
        assert_eq!(pick_token(None, None, Some("s".into())).as_deref(), Some("s"));
        assert_eq!(pick_token(None, None, None), None);
    }

    #[test]
    fn invalid_explicit_url_is_an_error() {
        let err = resolve_target(&args(&["potion-tauri", "--url", "ftp://nope"]))
            .expect_err("invalid url must not fall back to localhost");
        assert!(err.contains("invalid --url"));
    }

    #[test]
    fn nested_port_key_does_not_win() {
        let dir = tempfile::tempdir().unwrap();
        let config = dir.path().join("config.yaml");
        std::fs::write(&config, "server:\n  port: 9999\nport: 7420\n").unwrap();
        assert_eq!(read_port(&config), 7420);
    }

    #[test]
    fn window_is_the_compose_size() {
        assert_eq!((WINDOW_WIDTH, WINDOW_HEIGHT), (1280.0, 820.0));
    }
}
