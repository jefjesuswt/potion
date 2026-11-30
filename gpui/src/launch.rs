use clap::Parser;
use std::path::{Path, PathBuf};

/// Where the hub lives and the auth token used to connect.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct HubEndpoint {
    pub url: String,
    pub token: String,
}

#[derive(Debug, Parser)]
#[command(name = "potion-gpui", about = "Potion desktop client")]
struct CliArgs {
    #[arg(long)]
    potion_home: Option<PathBuf>,
    #[arg(long)]
    url: Option<String>,
    #[arg(long)]
    token: Option<String>,
    #[cfg(feature = "control")]
    #[arg(long, value_name = "SOCKET")]
    control: Option<PathBuf>,
}

/// Resolved launch target computed from CLI flags.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LaunchTarget {
    pub config_dir: PathBuf,
    pub explicit: Option<HubEndpoint>,
    pub discover_home: Option<PathBuf>,
    #[cfg(feature = "control")]
    pub control_socket: Option<PathBuf>,
}

/// Parses CLI arguments for the binary, exiting cleanly on `--help` / `--version`.
pub fn parse_launch_args_or_exit<I, S>(args: I, default_config_dir: PathBuf) -> LaunchTarget
where
    I: IntoIterator<Item = S>,
    S: Into<std::ffi::OsString> + Clone,
{
    let args: Vec<std::ffi::OsString> = args.into_iter().map(Into::into).collect();
    if let Err(err) = CliArgs::try_parse_from(&args) {
        if matches!(
            err.kind(),
            clap::error::ErrorKind::DisplayHelp | clap::error::ErrorKind::DisplayVersion
        ) {
            err.exit();
        }
    }
    parse_launch_args(args, default_config_dir)
}

/// Resolves which hub to connect to from CLI flags (`--potion-home`, `--url`/`--token`).
pub fn parse_launch_args<I, S>(args: I, default_config_dir: PathBuf) -> LaunchTarget
where
    I: IntoIterator<Item = S>,
    S: Into<std::ffi::OsString> + Clone,
{
    let parsed = match CliArgs::try_parse_from(args) {
        Ok(p) => p,
        Err(_) => {
            return LaunchTarget {
                config_dir: default_config_dir,
                explicit: None,
                discover_home: None,
                #[cfg(feature = "control")]
                control_socket: None,
            };
        }
    };

    #[cfg(feature = "control")]
    let control_socket = parsed.control.filter(|p| !p.as_os_str().is_empty());

    if let (Some(url), Some(token)) = (parsed.url, parsed.token) {
        if !url.trim().is_empty() && !token.trim().is_empty() {
            return LaunchTarget {
                config_dir: std::env::temp_dir().join("potion-desktop-adhoc"),
                explicit: Some(HubEndpoint { url, token }),
                discover_home: None,
                #[cfg(feature = "control")]
                control_socket,
            };
        }
    }

    if let Some(home) = parsed.potion_home {
        if !home.as_os_str().is_empty() {
            return LaunchTarget {
                config_dir: home.join(".desktop-config"),
                explicit: None,
                discover_home: Some(home),
                #[cfg(feature = "control")]
                control_socket,
            };
        }
    }

    LaunchTarget {
        config_dir: default_config_dir,
        explicit: None,
        discover_home: None,
        #[cfg(feature = "control")]
        control_socket,
    }
}

/// Default config directory (`~/.config/potion`).
pub fn default_config_dir() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(".config")
        .join("potion")
}

/// Resolves `POTION_HOME`: explicit override, `POTION_HOME` env var, or `~/.potion`.
pub fn resolve_potion_home(potion_home_env: Option<&Path>) -> PathBuf {
    potion_home_env
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("POTION_HOME").map(PathBuf::from))
        .unwrap_or_else(|| {
            dirs::home_dir()
                .unwrap_or_else(|| PathBuf::from("."))
                .join(".potion")
        })
}

/// Discovers a local hub from `POTION_HOME` (or `~/.potion`): reads `token` and `config.yaml` port.
pub fn discover_local_hub(potion_home_env: Option<&Path>) -> Option<HubEndpoint> {
    let home = resolve_potion_home(potion_home_env);

    let token_raw = std::fs::read_to_string(home.join("token")).ok()?;
    let token = token_raw.trim().to_string();
    if token.is_empty() {
        return None;
    }

    let port = read_hub_port(&home.join("config.yaml"));
    Some(HubEndpoint {
        url: format!("ws://127.0.0.1:{port}/ws"),
        token,
    })
}

/// Parses `port: <number>` from `config.yaml`, defaulting to 7317.
pub fn read_hub_port(config_path: &Path) -> u16 {
    let Ok(text) = std::fs::read_to_string(config_path) else {
        return 7317;
    };
    for line in text.lines() {
        let trimmed = line.trim();
        let Some(rest) = trimmed.strip_prefix("port:") else {
            continue;
        };
        let without_comment = rest.split('#').next().unwrap_or("").trim();
        if let Ok(port) = without_comment.parse::<u16>() {
            return port;
        }
    }
    7317
}
