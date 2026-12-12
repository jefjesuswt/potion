//! Token in a `0600` file under `~/.config/potion` (docs/web-migration.md §1.3).
//! Kept out of `localStorage`: the web finds it through `window.potionBridge.get_token`.
use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[cfg(unix)]
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};

pub const TOKEN_FILE: &str = "web-token";

pub fn default_path() -> PathBuf {
    dirs::config_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join(".config")))
        .unwrap_or_else(|| PathBuf::from("."))
        .join("potion")
        .join(TOKEN_FILE)
}

#[derive(Debug, Clone)]
pub struct TokenStore {
    path: PathBuf,
}

impl Default for TokenStore {
    fn default() -> Self {
        Self::new(default_path())
    }
}

impl TokenStore {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn get(&self) -> Option<String> {
        let raw = fs::read_to_string(&self.path).ok()?;
        let token = raw.trim().to_string();
        (!token.is_empty()).then_some(token)
    }

    /// Writes through a sibling temp file (`0600`) and renames it, so a crash cannot leave a half token.
    pub fn set(&self, token: &str) -> io::Result<()> {
        let parent = self
            .path
            .parent()
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "token path has no parent"))?;
        fs::create_dir_all(parent)?;
        let mut tmp = OsString::from(self.path.as_os_str());
        tmp.push(".tmp");
        let tmp = PathBuf::from(tmp);
        let mut file = {
            let mut opts = fs::OpenOptions::new();
            opts.write(true).create(true).truncate(true);
            #[cfg(unix)]
            opts.mode(0o600);
            opts.open(&tmp)?
        };
        use std::io::Write;
        file.write_all(token.trim().as_bytes())?;
        file.sync_all()?;
        drop(file);
        #[cfg(unix)]
        fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600))?;
        fs::rename(&tmp, &self.path)?;
        Ok(())
    }

    pub fn clear(&self) -> io::Result<()> {
        match fs::remove_file(&self.path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e),
        }
    }
}

/// The token the web sees this run: an explicit `--token`, else the saved one.
/// `set_token` from the web (pairing) replaces both.
#[derive(Debug)]
pub struct TokenState {
    store: TokenStore,
    session: Mutex<Option<String>>,
}

impl TokenState {
    pub fn new(store: TokenStore, initial: Option<String>) -> Self {
        Self {
            store,
            session: Mutex::new(initial),
        }
    }

    pub fn get(&self) -> Option<String> {
        self.session
            .lock()
            .ok()
            .and_then(|s| s.clone())
            .or_else(|| self.store.get())
    }

    pub fn set(&self, token: &str) -> io::Result<()> {
        let token = token.trim();
        if token.is_empty() {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "empty token"));
        }
        self.store.set(token)?;
        if let Ok(mut session) = self.session.lock() {
            *session = Some(token.to_string());
        }
        Ok(())
    }

    pub fn clear(&self) -> io::Result<()> {
        if let Ok(mut session) = self.session.lock() {
            *session = None;
        }
        self.store.clear()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_and_clear() {
        let dir = tempfile::tempdir().unwrap();
        let store = TokenStore::new(dir.path().join("potion").join(TOKEN_FILE));
        assert_eq!(store.get(), None);
        store.set("  abc  ").unwrap();
        assert_eq!(store.get().as_deref(), Some("abc"));
        store.set("def").unwrap();
        assert_eq!(store.get().as_deref(), Some("def"));
        store.clear().unwrap();
        assert_eq!(store.get(), None);
        store.clear().unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn token_file_is_private() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("token");
        let store = TokenStore::new(path.clone());
        store.set("abc").unwrap();
        let mode = fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
    }

    #[test]
    fn session_token_wins_until_replaced() {
        let dir = tempfile::tempdir().unwrap();
        let state = TokenState::new(TokenStore::new(dir.path().join("token")), Some("explicit".into()));
        assert_eq!(state.get().as_deref(), Some("explicit"));
        state.set("paired").unwrap();
        assert_eq!(state.get().as_deref(), Some("paired"));
        state.clear().unwrap();
        assert_eq!(state.get(), None);
    }
}
