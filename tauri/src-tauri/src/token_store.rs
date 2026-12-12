//! Token per hub origin, in a `0600` file under `~/.config/potion` (docs/web-migration.md §1.3).
//! Keyed by origin so switching `--potion-home` or `--url` does not reuse another hub's token.
use std::collections::BTreeMap;
use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[cfg(unix)]
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};

pub const TOKEN_FILE: &str = "web-tokens.json";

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

    fn read_map(&self) -> BTreeMap<String, String> {
        let Ok(raw) = fs::read_to_string(&self.path) else {
            return BTreeMap::new();
        };
        serde_json::from_str(&raw).unwrap_or_default()
    }

    pub fn get(&self, origin: &str) -> Option<String> {
        self.read_map()
            .get(origin)
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
    }


    /// Writes through a sibling temp file (`0600`) and renames it, so a crash cannot leave half a map.
    pub fn set(&self, origin: &str, token: &str) -> io::Result<()> {
        let token = token.trim();
        if token.is_empty() {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "empty token"));
        }
        let mut map = self.read_map();
        map.insert(origin.to_string(), token.to_string());
        self.write_map(&map)
    }

    pub fn clear(&self, origin: &str) -> io::Result<()> {
        let mut map = self.read_map();
        if map.remove(origin).is_none() {
            return Ok(());
        }
        self.write_map(&map)
    }

    fn write_map(&self, map: &BTreeMap<String, String>) -> io::Result<()> {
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
        file.write_all(serde_json::to_string(map)?.as_bytes())?;
        file.sync_all()?;
        drop(file);
        #[cfg(unix)]
        fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600))?;
        fs::rename(&tmp, &self.path)?;
        Ok(())
    }
}

/// The token the web sees this run: an explicit `--token` wins, else the saved token for this origin.
/// `set_token` from the web (pairing) replaces both for the current origin.
#[derive(Debug)]
pub struct TokenState {
    store: TokenStore,
    origin: String,
    /// Only tokens paired for a remote hub are written to disk. A local hub's token
    /// is read from its own `POTION_HOME` on every launch, and `--token` is session-only.
    persist: bool,
    session: Mutex<Option<String>>,
}

impl TokenState {
    pub fn new(store: TokenStore, origin: String, initial: Option<String>, persist: bool) -> Self {
        Self {
            store,
            origin,
            persist,
            session: Mutex::new(initial),
        }
    }

    pub fn origin(&self) -> &str {
        &self.origin
    }

    pub fn get(&self) -> Option<String> {
        self.session
            .lock()
            .ok()
            .and_then(|s| s.clone())
            .or_else(|| self.store.get(&self.origin))
    }

    pub fn set(&self, token: &str) -> io::Result<()> {
        let token = token.trim();
        if token.is_empty() {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "empty token"));
        }
        if self.persist {
            self.store.set(&self.origin, token)?;
        }
        if let Ok(mut session) = self.session.lock() {
            *session = Some(token.to_string());
        }
        Ok(())
    }

    pub fn clear(&self) -> io::Result<()> {
        if let Ok(mut session) = self.session.lock() {
            *session = None;
        }
        self.store.clear(&self.origin)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_per_origin() {
        let dir = tempfile::tempdir().unwrap();
        let store = TokenStore::new(dir.path().join("potion").join(TOKEN_FILE));
        assert_eq!(store.get("http://127.0.0.1:7317"), None);
        store.set("http://127.0.0.1:7317", "  a  ").unwrap();
        store.set("http://127.0.0.1:7419", "b").unwrap();
        assert_eq!(store.get("http://127.0.0.1:7317").as_deref(), Some("a"));
        assert_eq!(store.get("http://127.0.0.1:7419").as_deref(), Some("b"));
        store.clear("http://127.0.0.1:7317").unwrap();
        assert_eq!(store.get("http://127.0.0.1:7317"), None);
        assert_eq!(store.get("http://127.0.0.1:7419").as_deref(), Some("b"));
    }

    #[cfg(unix)]
    #[test]
    fn token_file_is_private() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("tokens.json");
        let store = TokenStore::new(path.clone());
        store.set("http://hub", "abc").unwrap();
        let mode = fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
    }

    #[test]
    fn session_only_tokens_are_not_written() {
        let dir = tempfile::tempdir().unwrap();
        let store = TokenStore::new(dir.path().join("tokens.json"));
        let state = TokenState::new(store.clone(), "http://hub".into(), None, false);
        state.set("explicit").unwrap();
        assert_eq!(state.get().as_deref(), Some("explicit"));
        assert_eq!(store.get("http://hub"), None);
    }

    #[test]
    fn session_token_wins_until_replaced() {
        let dir = tempfile::tempdir().unwrap();
        let state = TokenState::new(
            TokenStore::new(dir.path().join("token")),
            "http://hub".into(),
            Some("explicit".into()),
            true,
        );
        assert_eq!(state.get().as_deref(), Some("explicit"));
        state.set("paired").unwrap();
        assert_eq!(state.get().as_deref(), Some("paired"));
        state.clear().unwrap();
        assert_eq!(state.get(), None);
    }

}
