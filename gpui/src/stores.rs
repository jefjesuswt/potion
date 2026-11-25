use crate::launch::HubEndpoint;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Persists the paired hub URL and auth token.
pub trait EndpointStore: Send + Sync {
    fn load(&self) -> Option<HubEndpoint>;
    fn save(&self, endpoint: &HubEndpoint) -> std::io::Result<()>;
    fn clear(&self) -> std::io::Result<()>;
}

/// Persists the last seen session event `seq` for replay on reconnect.
pub trait SeqStore: Send + Sync {
    fn load(&self) -> Option<i64>;
    fn save(&self, seq: i64);
}

#[derive(Debug)]
pub struct FileEndpointStore {
    path: PathBuf,
}

impl FileEndpointStore {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }
}

impl EndpointStore for FileEndpointStore {
    fn load(&self) -> Option<HubEndpoint> {
        let raw = std::fs::read_to_string(&self.path).ok()?;
        serde_json::from_str(&raw).ok()
    }

    fn save(&self, endpoint: &HubEndpoint) -> std::io::Result<()> {
        let json = serde_json::to_string(endpoint)
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
        write_private(&self.path, &json)
    }

    fn clear(&self) -> std::io::Result<()> {
        match std::fs::remove_file(&self.path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e),
        }
    }
}

#[derive(Debug)]
pub struct FileSeqStore {
    path: PathBuf,
    cached: Mutex<Option<i64>>,
}

impl FileSeqStore {
    pub fn new(path: PathBuf) -> Self {
        let initial = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| s.trim().parse::<i64>().ok());
        Self {
            path,
            cached: Mutex::new(initial),
        }
    }
}

impl SeqStore for FileSeqStore {
    fn load(&self) -> Option<i64> {
        *self.cached.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn save(&self, seq: i64) {
        *self.cached.lock().unwrap_or_else(|e| e.into_inner()) = Some(seq);
        let _ = write_private(&self.path, &seq.to_string());
    }
}

#[derive(Debug, Default)]
pub struct InMemorySeqStore {
    seq: Mutex<Option<i64>>,
}

impl InMemorySeqStore {
    pub fn new(seq: Option<i64>) -> Self {
        Self {
            seq: Mutex::new(seq),
        }
    }
}

impl SeqStore for InMemorySeqStore {
    fn load(&self) -> Option<i64> {
        *self.seq.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn save(&self, seq: i64) {
        *self.seq.lock().unwrap_or_else(|e| e.into_inner()) = Some(seq);
    }
}

/// Atomically writes `text` to `path` with mode `0600` on Unix.
pub fn write_private(path: &Path, text: &str) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("data");
    let tmp = path.with_file_name(format!("{file_name}.tmp"));
    std::fs::write(&tmp, text)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600))?;
    }

    std::fs::rename(&tmp, path)
}
