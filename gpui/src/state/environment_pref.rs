//! The environment chosen in the selector, one for the sidebar and the board, saved per device like the
//! playful mode (`<config>/environment`), not in the hub.
use super::environments::EnvChoice;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

static CHOICE: Mutex<EnvChoice> = Mutex::new(EnvChoice::All);
static STORE: OnceLock<PathBuf> = OnceLock::new();

#[cfg(test)]
std::thread_local! {
    static TEST_CHOICE: std::cell::RefCell<Option<EnvChoice>> = const { std::cell::RefCell::new(None) };
}

pub fn current() -> EnvChoice {
    #[cfg(test)]
    if let Some(c) = TEST_CHOICE.with(|c| c.borrow().clone()) {
        return c;
    }
    CHOICE.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Sets the choice and remembers it in the file given to [`load`], if any (tests: this thread only).
pub fn set(choice: EnvChoice) {
    #[cfg(test)]
    TEST_CHOICE.with(|c| *c.borrow_mut() = Some(choice));
    #[cfg(not(test))]
    {
        if let Some(path) = STORE.get() {
            let _ = std::fs::write(path, choice.code());
        }
        *CHOICE.lock().unwrap_or_else(|e| e.into_inner()) = choice;
    }
}

/// Reads the saved choice from `path` (missing file = all environments).
pub fn load(path: &Path) {
    let saved = std::fs::read_to_string(path).map(|s| EnvChoice::from_code(&s)).unwrap_or_default();
    let _ = STORE.set(path.to_path_buf());
    *CHOICE.lock().unwrap_or_else(|e| e.into_inner()) = saved;
}
