//! `window.potionBridge` for the hub web UI (docs/web-migration.md §1.4).
//! Minimal on purpose: token store, presence and `potion://` links. Dictation, native
//! notifications and the file picker are Phase 4.2; the bridge advertises only what it has.
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::State;

use crate::token_store::TokenState;

/// Inject before the page parses. Must stay in sync with `web/src/bridge/types.ts`.
pub const SCRIPT: &str = include_str!("bridge.js");
pub const CAPS: [&str; 3] = ["presence", "links", "store"];

/// Last focus state reported by the web. Phase 4.2 will use it for desktop notifications.
#[derive(Debug, Default)]
pub struct PresenceState(pub AtomicBool);

#[tauri::command]
pub fn get_token(state: State<'_, TokenState>) -> Option<String> {
    state.get()
}

#[tauri::command]
pub fn set_token(state: State<'_, TokenState>, token: String) -> Result<(), String> {
    state.set(&token).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn clear_token(state: State<'_, TokenState>) -> Result<(), String> {
    state.clear().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_presence(state: State<'_, PresenceState>, foreground: bool) {
    state.0.store(foreground, Ordering::Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn script_exposes_only_the_minimal_caps() {
        for cap in CAPS {
            assert!(SCRIPT.contains(&format!("\"{cap}\"")), "missing cap {cap}");
        }
        for command in ["get_token", "set_token", "clear_token", "set_presence", "open_link"] {
            assert!(SCRIPT.contains(command), "missing {command}");
        }
    }

    #[test]
    fn script_keeps_the_unavailable_messages_of_the_stub() {
        assert!(SCRIPT.contains("voice_unavailable"));
        assert!(SCRIPT.contains("Desktop notifications are not available yet"));
        assert!(SCRIPT.contains("attach_unsupported"));
    }

    #[test]
    fn script_does_not_claim_unimplemented_caps() {
        for cap in ["dictate", "notify", "pick_files"] {
            assert!(!CAPS.contains(&cap));
        }
    }
}
