//! Unix domain socket server (mode 0600) for the GPUI control port.
use super::protocol::ControlResponse;
use async_channel::{bounded, unbounded, Receiver, Sender};
use std::io::{self, BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
#[cfg(unix)]
use std::os::unix::net::{UnixListener, UnixStream};

/// One raw JSON-line request arriving from a socket client with its single-use reply channel.
pub struct IncomingRequest {
    pub line: String,
    pub reply: Sender<ControlResponse>,
}

/// Owns the listening Unix socket and cleans it up when dropped.
pub struct ControlServer {
    path: PathBuf,
    stopped: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl ControlServer {
    pub fn path(&self) -> &Path {
        &self.path
    }

    #[cfg(unix)]
    pub fn start(path: PathBuf) -> io::Result<(Self, Receiver<IncomingRequest>)> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        if std::fs::symlink_metadata(&path).is_ok() {
            std::fs::remove_file(&path)?;
        }

        let listener = UnixListener::bind(&path)?;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;

        let (tx, rx) = unbounded::<IncomingRequest>();
        let stopped = Arc::new(AtomicBool::new(false));
        let stop_flag = Arc::clone(&stopped);

        let thread = thread::Builder::new()
            .name("potion-control-socket".into())
            .spawn(move || {
                for incoming in listener.incoming() {
                    if stop_flag.load(Ordering::SeqCst) {
                        break;
                    }
                    let Ok(stream) = incoming else {
                        continue;
                    };
                    let conn_tx = tx.clone();
                    let _ = thread::Builder::new()
                        .name("potion-control-conn".into())
                        .spawn(move || serve_connection(stream, conn_tx));
                }
            })?;

        Ok((
            Self {
                path,
                stopped,
                thread: Some(thread),
            },
            rx,
        ))
    }

    #[cfg(not(unix))]
    pub fn start(_path: PathBuf) -> io::Result<(Self, Receiver<IncomingRequest>)> {
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "Unix domain sockets are only supported on Unix platforms",
        ))
    }
}

#[cfg(unix)]
fn serve_connection(stream: UnixStream, tx: Sender<IncomingRequest>) {
    let Ok(mut writer) = stream.try_clone() else {
        return;
    };
    let mut reader = BufReader::new(stream);
    let mut line = String::new();

    loop {
        line.clear();
        let Ok(n) = reader.read_line(&mut line) else {
            break;
        };
        if n == 0 {
            break;
        }
        let (reply_tx, reply_rx) = bounded(1);
        let response = if tx
            .send_blocking(IncomingRequest {
                line: line.clone(),
                reply: reply_tx,
            })
            .is_err()
        {
            ControlResponse::err("Potion control loop is shutting down.")
        } else {
            reply_rx
                .recv_blocking()
                .unwrap_or_else(|_| ControlResponse::err("Potion closed before replying."))
        };

        let mut encoded = serde_json::to_string(&response)
            .unwrap_or_else(|_| r#"{"ok":false,"error":"Failed to encode response"}"#.into());
        encoded.push('\n');
        if writer.write_all(encoded.as_bytes()).is_err() || writer.flush().is_err() {
            break;
        }
    }
}

impl Drop for ControlServer {
    fn drop(&mut self) {
        self.stopped.store(true, Ordering::SeqCst);
        #[cfg(unix)]
        {
            // Wake the blocking accept() call so the listener thread exits cleanly.
            let _ = UnixStream::connect(&self.path);
        }
        if let Some(handle) = self.thread.take() {
            let _ = handle.join();
        }
        let _ = std::fs::remove_file(&self.path);
    }
}
