//! CLI client for the Potion GPUI control socket (`cargo build --features control`).
use clap::{Parser, Subcommand, ValueEnum};
use potion_gpui::control::format::format_human;
use potion_gpui::control::protocol::{
    ControlCommand, ControlResponse, WaitState, DEFAULT_WAIT_TIMEOUT_MS,
};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::Duration;

#[cfg(unix)]
use std::os::unix::net::UnixStream;

const EXAMPLES: &str = "\
Examples:
  export POTION_CONTROL=/tmp/potion.sock
  cargo run --features control --bin potion-gpui -- --control \"$POTION_CONTROL\"

  potion-ctl ping
  potion-ctl tree --visible
  potion-ctl click sidebar_plus
  potion-ctl click assign_opt-0 --index 1
  potion-ctl hover pipeline_step_build
  potion-ctl type \"hola\"
  potion-ctl key escape
  potion-ctl key ctrl-a
  potion-ctl scroll chat_feed -240
  potion-ctl wait board_title --state visible --timeout 5000
  potion-ctl text connection_status --json";

#[derive(Debug, Parser)]
#[command(
    name = "potion-ctl",
    version,
    about = "Control a running Potion GPUI desktop window over its Unix control socket",
    after_help = EXAMPLES,
)]
struct Cli {
    /// Path to the Potion GPUI control socket (defaults to $POTION_CONTROL).
    #[arg(long, global = true, value_name = "PATH")]
    socket: Option<PathBuf>,

    /// Emit raw single-line JSON responses from the app.
    #[arg(long, global = true)]
    json: bool,

    #[command(subcommand)]
    command: Command,
}

#[derive(Debug, Clone, Copy, ValueEnum)]
enum CliWaitState {
    Present,
    Visible,
    Absent,
}

impl From<CliWaitState> for WaitState {
    fn from(value: CliWaitState) -> Self {
        match value {
            CliWaitState::Present => WaitState::Present,
            CliWaitState::Visible => WaitState::Visible,
            CliWaitState::Absent => WaitState::Absent,
        }
    }
}

#[derive(Debug, Subcommand)]
enum Command {
    /// Check connectivity, Potion version, window size, and element count.
    Ping,
    /// List registered test_support elements with bounds, labels, and state.
    Tree {
        /// Only include elements currently visible in the window viewport.
        #[arg(long, alias = "visible-only")]
        visible: bool,
    },
    /// Move pointer to the center of an element and left-click it.
    Click {
        id: String,
        /// Disambiguate when multiple elements share the same id (0-based).
        #[arg(long)]
        index: Option<usize>,
    },
    /// Move pointer to the center of an element without clicking (triggers tooltips).
    Hover {
        id: String,
        #[arg(long)]
        index: Option<usize>,
    },
    /// Type text into the currently focused input control.
    Type { text: String },
    /// Dispatch a keystroke or shortcut in GPUI syntax (e.g. escape, enter, ctrl-a).
    Key { keys: String },
    /// Dispatch a vertical scroll event (in pixels) over an element.
    Scroll {
        id: String,
        /// Vertical scroll delta in pixels (negative scrolls down).
        #[arg(allow_hyphen_values = true)]
        dy: f32,
        #[arg(long)]
        index: Option<usize>,
    },
    /// Poll frame-by-frame until an element reaches the desired state.
    Wait {
        id: String,
        #[arg(long, value_enum, default_value_t = CliWaitState::Visible)]
        state: CliWaitState,
        /// Maximum time to wait in milliseconds.
        #[arg(long, default_value_t = DEFAULT_WAIT_TIMEOUT_MS)]
        timeout: u64,
    },
    /// Read the accessible label and value of an element.
    Text {
        id: String,
        #[arg(long)]
        index: Option<usize>,
    },
}

impl Command {
    fn into_protocol(self) -> ControlCommand {
        match self {
            Self::Ping => ControlCommand::Ping,
            Self::Tree { visible } => ControlCommand::Tree { visible_only: visible },
            Self::Click { id, index } => ControlCommand::Click { id, index },
            Self::Hover { id, index } => ControlCommand::Hover { id, index },
            Self::Type { text } => ControlCommand::Type { text },
            Self::Key { keys } => ControlCommand::Key { keys },
            Self::Scroll { id, dy, index } => ControlCommand::Scroll { id, dy, index },
            Self::Wait { id, state, timeout } => ControlCommand::Wait {
                id,
                state: state.into(),
                timeout_ms: timeout,
            },
            Self::Text { id, index } => ControlCommand::Text { id, index },
        }
    }
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    let socket = cli
        .socket
        .or_else(|| std::env::var_os("POTION_CONTROL").map(PathBuf::from))
        .filter(|p| !p.as_os_str().is_empty());
    let Some(socket) = socket else {
        return fail(
            cli.json,
            "No control socket specified. Pass --socket <path> or set POTION_CONTROL=<path>, and start Potion with: potion-gpui --control <path> (built with --features control).",
        );
    };

    let cmd = cli.command.into_protocol();
    let timeout = match &cmd {
        ControlCommand::Wait { timeout_ms, .. } => Duration::from_millis(timeout_ms.saturating_add(5_000)),
        // Generous: the first frame of a heavy screen on a loaded host can take seconds (seen: 6 s).
        _ => Duration::from_secs(30),
    };

    let raw = match send_command(&socket, &cmd, timeout) {
        Ok(line) => line,
        Err(msg) => return fail(cli.json, &msg),
    };

    let resp: ControlResponse = match serde_json::from_str(&raw) {
        Ok(r) => r,
        Err(err) => return fail(cli.json, &format!("Invalid JSON response from Potion: {err} (raw: {raw})")),
    };

    if cli.json {
        println!("{raw}");
        return if resp.ok { ExitCode::SUCCESS } else { ExitCode::FAILURE };
    }

    if !resp.ok {
        eprintln!("Error: {}", resp.error.as_deref().unwrap_or("unknown error"));
        return ExitCode::FAILURE;
    }

    print!("{}", format_human(&cmd, &resp));
    ExitCode::SUCCESS
}

fn fail(as_json: bool, message: &str) -> ExitCode {
    if as_json {
        let resp = ControlResponse::err(message);
        println!("{}", serde_json::to_string(&resp).unwrap_or_default());
    } else {
        eprintln!("Error: {message}");
    }
    ExitCode::FAILURE
}

#[cfg(unix)]
fn send_command(socket: &Path, cmd: &ControlCommand, read_timeout: Duration) -> Result<String, String> {
    let mut stream = UnixStream::connect(socket).map_err(|err| {
        format!(
            "Cannot connect to control socket \"{}\": {err}. Start Potion with: potion-gpui --control {} (built with `cargo build --features control`).",
            socket.display(),
            socket.display()
        )
    })?;
    let _ = stream.set_read_timeout(Some(read_timeout));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let mut req = serde_json::to_string(cmd).map_err(|e| format!("Failed to encode request: {e}"))?;
    req.push('\n');
    stream.write_all(req.as_bytes()).map_err(|e| format!("Failed to write to socket: {e}"))?;
    stream.flush().map_err(|e| format!("Failed to flush socket: {e}"))?;

    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    let n = reader.read_line(&mut line).map_err(|e| format!("Failed to read response: {e}"))?;
    if n == 0 {
        return Err("Potion closed the control socket without replying.".into());
    }
    Ok(line.trim_end_matches(['\r', '\n']).to_string())
}

#[cfg(not(unix))]
fn send_command(_socket: &Path, _cmd: &ControlCommand, _timeout: Duration) -> Result<String, String> {
    Err("potion-ctl requires Unix domain sockets.".into())
}
