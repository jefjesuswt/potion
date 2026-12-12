//! `window.potionBridge` for the hub web UI (docs/web-migration.md §1.4).
//! Minimal on purpose: token store, presence and `potion://` links. Dictation, native
//! notifications and the file picker are Phase 4.2; the bridge advertises only what it has.
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::State;

use crate::token_store::TokenState;

/// Inject before the page parses. Must stay in sync with `web/src/bridge/types.ts`.
pub const SCRIPT_TEMPLATE: &str = include_str!("bridge.js");
/// Local hub: the native commands are allowed by the remote capability.
pub const LOCAL_CAPS: [&str; 3] = ["presence", "links", "store"];
/// Remote hub: Tauri IPC is local-only, so only the pure-JS link/router helper is promised.
/// Pairing falls back to the browser's localStorage (the page's own `saveToken` catch).
pub const REMOTE_CAPS: [&str; 1] = ["links"];

pub fn caps(local: bool) -> &'static [&'static str] {
    if local {
        &LOCAL_CAPS
    } else {
        &REMOTE_CAPS
    }
}

/// Last focus state reported by the web. Phase 4.2 will use it for desktop notifications.
#[derive(Debug, Default)]
pub struct PresenceState(pub AtomicBool);

/// Origin of the hub window; commands reject invokes coming from another page.
#[derive(Debug, Clone)]
pub struct HubOrigin(pub String);

fn json(value: &str) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "\"\"".into())
}

/// The script gets the current token from the origin-checked `get_token` command on a
/// local hub; a remote one uses the boot token (no local IPC).
pub fn script(hub_base: &str, token: Option<&str>, caps: &[&str]) -> String {
    let caps = serde_json::to_string(caps).unwrap_or_else(|_| "[]".into());
    SCRIPT_TEMPLATE
        .replace("__POTION_HUB_BASE__", &json(hub_base))
        .replace("__POTION_TOKEN__", &json(token.unwrap_or("")))
        .replace("__POTION_CAPS__", &caps)
}

fn from_hub(webview: &tauri::Webview, origin: &HubOrigin) -> bool {
    webview
        .url()
        .ok()
        .map(|u| u.origin().ascii_serialization() == origin.0)
        .unwrap_or(false)
}

/// Current token for the calling hub page. Origin-checked: another localhost page
/// cannot read it. Local hubs only (remote capability has no `store`).
#[tauri::command]
pub fn get_token(
    webview: tauri::Webview,
    origin: State<'_, HubOrigin>,
    state: State<'_, TokenState>,
) -> Result<Option<String>, String> {
    if !from_hub(&webview, &origin) {
        return Err("not the hub page".into());
    }
    Ok(state.get())
}

#[tauri::command]
pub fn set_token(
    webview: tauri::Webview,
    origin: State<'_, HubOrigin>,
    state: State<'_, TokenState>,
    token: String,
) -> Result<(), String> {
    if !from_hub(&webview, &origin) {
        return Err("not the hub page".into());
    }
    state.set(&token).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn clear_token(
    webview: tauri::Webview,
    origin: State<'_, HubOrigin>,
    state: State<'_, TokenState>,
) -> Result<(), String> {
    if !from_hub(&webview, &origin) {
        return Err("not the hub page".into());
    }
    state.clear().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_presence(
    webview: tauri::Webview,
    origin: State<'_, HubOrigin>,
    state: State<'_, PresenceState>,
    foreground: bool,
) -> Result<(), String> {
    if !from_hub(&webview, &origin) {
        return Err("not the hub page".into());
    }
    state.0.store(foreground, Ordering::Relaxed);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn script_exposes_only_the_minimal_caps() {
        let js = script("http://127.0.0.1:7317", Some("tok"), caps(true));
        for cap in LOCAL_CAPS {
            assert!(js.contains(&format!("\"{cap}\"")), "missing cap {cap}");
        }
        for command in ["get_token", "set_token", "clear_token", "set_presence", "open_link"] {
            assert!(js.contains(command), "missing {command}");
        }
    }

    #[test]
    fn local_bridge_reads_the_current_token_and_remote_uses_the_boot_one() {
        let local = script("http://127.0.0.1:7317", Some("a\"b"), caps(true));
        assert!(local.contains("invoke(\"get_token\")"));
        let remote = script("http://192.168.0.2:7317", Some("a\"b"), caps(false));
        assert!(remote.contains(r#""a\"b""#));
        assert!(remote.contains(r#"var caps = ["links"]"#));
    }

    #[test]
    fn script_keeps_the_unavailable_messages_of_the_stub() {
        let js = script("http://hub", None, caps(true));
        assert!(js.contains("voice_unavailable"));
        assert!(js.contains("Desktop notifications are not available yet"));
        assert!(js.contains("attach_unsupported"));
    }

    #[test]
    fn script_does_not_claim_unimplemented_caps() {
        for cap in ["dictate", "notify", "pick_files"] {
            assert!(!LOCAL_CAPS.contains(&cap));
        }
        assert_eq!(caps(false), ["links"]);
    }
}
