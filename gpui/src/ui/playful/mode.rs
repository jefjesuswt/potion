//! The playful mode setting (`Full` / `Subtle` / `Off`, default `Subtle`), saved per device like the theme.
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlayfulMode {
    Full,
    Subtle,
    Off,
}

impl PlayfulMode {
    pub const ALL: [PlayfulMode; 3] = [PlayfulMode::Full, PlayfulMode::Subtle, PlayfulMode::Off];

    pub fn label(self) -> &'static str {
        match self {
            Self::Full => "Full",
            Self::Subtle => "Subtle",
            Self::Off => "Off",
        }
    }

    fn code(self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::Subtle => "subtle",
            Self::Off => "off",
        }
    }

    fn from_code(code: &str) -> Self {
        match code.trim() {
            "full" => Self::Full,
            "off" => Self::Off,
            _ => Self::Subtle,
        }
    }
}

static MODE: AtomicU8 = AtomicU8::new(1);
static STORE: OnceLock<PathBuf> = OnceLock::new();

#[cfg(test)]
std::thread_local! {
    static TEST_MODE: std::cell::Cell<Option<PlayfulMode>> = const { std::cell::Cell::new(None) };
}

pub fn current() -> PlayfulMode {
    #[cfg(test)]
    if let Some(m) = TEST_MODE.with(|c| c.get()) {
        return m;
    }
    PlayfulMode::ALL[MODE.load(Ordering::Relaxed) as usize]
}

/// Sets the mode and remembers it in the file given to [`load`], if any (tests: this thread only).
pub fn set(mode: PlayfulMode) {
    #[cfg(test)]
    {
        TEST_MODE.with(|c| c.set(Some(mode)));
        return;
    }
    #[cfg(not(test))]
    {
        MODE.store(PlayfulMode::ALL.iter().position(|m| *m == mode).unwrap_or(1) as u8, Ordering::Relaxed);
        if let Some(path) = STORE.get() {
            let _ = std::fs::write(path, mode.code());
        }
    }
}

/// Reads the saved mode from `path` (missing file = `Subtle`).
pub fn load(path: &Path) {
    let saved = std::fs::read_to_string(path).map(|s| PlayfulMode::from_code(&s)).unwrap_or(PlayfulMode::Subtle);
    let _ = STORE.set(path.to_path_buf());
    MODE.store(PlayfulMode::ALL.iter().position(|m| *m == saved).unwrap_or(1) as u8, Ordering::Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_round_trip_and_unknown_is_subtle() {
        for m in PlayfulMode::ALL {
            assert_eq!(PlayfulMode::from_code(m.code()), m);
        }
        assert_eq!(PlayfulMode::from_code("??\n"), PlayfulMode::Subtle);
    }
}
