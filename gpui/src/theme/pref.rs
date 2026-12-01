//! Light, dark or follow the system (Compose `ThemeMode`), saved like the language in `<config>/theme`.
use gpui_kit::WindowAppearance;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ThemePref {
    System,
    Light,
    Dark,
}

impl ThemePref {
    pub const ALL: [ThemePref; 3] = [ThemePref::System, ThemePref::Light, ThemePref::Dark];

    pub fn label(self) -> &'static str {
        match self {
            ThemePref::System => "System",
            ThemePref::Light => "Light",
            ThemePref::Dark => "Dark",
        }
    }

    fn code(self) -> &'static str {
        match self {
            ThemePref::System => "system",
            ThemePref::Light => "light",
            ThemePref::Dark => "dark",
        }
    }

    fn from_code(code: &str) -> Self {
        match code.trim() {
            "light" => ThemePref::Light,
            "dark" => ThemePref::Dark,
            _ => ThemePref::System,
        }
    }

    /// Whether this choice means dark colours, given what the system shows now.
    pub fn is_dark(self, system: WindowAppearance) -> bool {
        match self {
            ThemePref::Light => false,
            ThemePref::Dark => true,
            ThemePref::System => matches!(system, WindowAppearance::Dark | WindowAppearance::VibrantDark),
        }
    }
}

static PREF: AtomicU8 = AtomicU8::new(0);
static STORE: OnceLock<PathBuf> = OnceLock::new();
static REDUCE_MOTION: AtomicBool = AtomicBool::new(false);
static REDUCE_MOTION_STORE: OnceLock<PathBuf> = OnceLock::new();

#[cfg(test)]
std::thread_local! {
    static TEST_REDUCE_MOTION: std::cell::Cell<Option<bool>> = const { std::cell::Cell::new(None) };
}

pub fn reduce_motion() -> bool {
    #[cfg(test)]
    if let Some(v) = TEST_REDUCE_MOTION.with(|c| c.get()) {
        return v;
    }
    REDUCE_MOTION.load(Ordering::Relaxed)
}

pub fn set_reduce_motion(reduced: bool) {
    #[cfg(test)]
    {
        TEST_REDUCE_MOTION.with(|c| c.set(Some(reduced)));
        return;
    }
    #[cfg(not(test))]
    {
        REDUCE_MOTION.store(reduced, Ordering::Relaxed);
        if let Some(path) = REDUCE_MOTION_STORE.get() {
            let _ = std::fs::write(path, if reduced { "1" } else { "0" });
        }
    }
}

pub fn load_reduce_motion(path: &Path) {
    let saved = std::fs::read_to_string(path)
        .map(|s| matches!(s.trim(), "1" | "true" | "on"))
        .unwrap_or(false);
    let _ = REDUCE_MOTION_STORE.set(path.to_path_buf());
    REDUCE_MOTION.store(saved, Ordering::Relaxed);
}

pub fn current() -> ThemePref {
    ThemePref::ALL[PREF.load(Ordering::Relaxed) as usize]
}

/// Sets the preference and remembers it in the file given to [`load`], if any.
pub fn set(pref: ThemePref) {
    PREF.store(ThemePref::ALL.iter().position(|p| *p == pref).unwrap_or(0) as u8, Ordering::Relaxed);
    if let Some(path) = STORE.get() {
        let _ = std::fs::write(path, pref.code());
    }
}

/// Reads the saved preference from `path` (missing file = follow the system).
pub fn load(path: &Path) {
    let saved = std::fs::read_to_string(path).map(|s| ThemePref::from_code(&s)).unwrap_or(ThemePref::System);
    let _ = STORE.set(path.to_path_buf());
    set(saved);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn system_follows_the_window_appearance() {
        assert!(ThemePref::System.is_dark(WindowAppearance::Dark));
        assert!(!ThemePref::System.is_dark(WindowAppearance::Light));
        assert!(ThemePref::Dark.is_dark(WindowAppearance::Light));
        assert!(!ThemePref::Light.is_dark(WindowAppearance::VibrantDark));
        assert_eq!(ThemePref::from_code("dark\n"), ThemePref::Dark);
        assert_eq!(ThemePref::from_code("??"), ThemePref::System);
    }
}
