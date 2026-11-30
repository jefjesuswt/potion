//! Human-readable formatting for `potion-ctl` responses.
use super::protocol::{ControlCommand, ControlResponse, ElementNode};

/// Formats a successful control response for human-readable terminal output.
pub fn format_human(cmd: &ControlCommand, resp: &ControlResponse) -> String {
    let d = &resp.data;
    match cmd {
        ControlCommand::Ping => {
            let ver = d.get("version").and_then(|v| v.as_str()).unwrap_or("?");
            let w = d.get("window").and_then(|w| w.get("width")).and_then(|v| v.as_f64()).unwrap_or(0.0);
            let h = d.get("window").and_then(|w| w.get("height")).and_then(|v| v.as_f64()).unwrap_or(0.0);
            let n = d.get("elements").and_then(|v| v.as_u64()).unwrap_or(0);
            format!("Potion {ver} · {w:.0}x{h:.0} · {n} elements\n")
        }
        ControlCommand::Tree { .. } => {
            let elems: Vec<ElementNode> = d
                .get("elements")
                .cloned()
                .and_then(|v| serde_json::from_value(v).ok())
                .unwrap_or_default();
            if elems.is_empty() {
                return "(no elements)\n".into();
            }
            elems.iter().map(|e| format!("{}\n", format_element_line(e))).collect()
        }
        ControlCommand::Click { id, .. } => format!(
            "Clicked {id} at ({:.0}, {:.0})\n",
            d.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0),
            d.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0),
        ),
        ControlCommand::Hover { id, .. } => format!(
            "Hovered {id} at ({:.0}, {:.0})\n",
            d.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0),
            d.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0),
        ),
        ControlCommand::Type { .. } => format!(
            "Typed {} chars\n",
            d.get("typed").and_then(|v| v.as_u64()).unwrap_or(0),
        ),
        ControlCommand::Key { keys } => format!("Pressed {keys}\n"),
        ControlCommand::Scroll { id, dy, .. } => format!("Scrolled {id} by dy={dy:.0}\n"),
        ControlCommand::Wait { id, state, .. } => format!(
            "Ready: {id} is {} ({} ms)\n",
            state.as_str(),
            d.get("elapsed_ms").and_then(|v| v.as_u64()).unwrap_or(0),
        ),
        ControlCommand::Text { .. } => {
            let mut lines = Vec::new();
            if let Some(label) = d.get("label").and_then(|v| v.as_str()) {
                lines.push(format!("label: {label}"));
            }
            if let Some(value) = d.get("value").and_then(|v| v.as_str()) {
                lines.push(format!("value: {value}"));
            }
            if lines.is_empty() { "(empty)\n".into() } else { format!("{}\n", lines.join("\n")) }
        }
    }
}

pub fn format_element_line(e: &ElementNode) -> String {
    let mut parts = vec![e.id.clone()];
    if let Some(role) = &e.role {
        parts.push(format!("[{role}]"));
    }
    if let Some(label) = &e.label {
        parts.push(format!("{label:?}"));
    }
    if let Some(value) = &e.value {
        parts.push(format!("value={value:?}"));
    }
    parts.push(format!("({:.0},{:.0} {:.0}x{:.0})", e.bounds.x, e.bounds.y, e.bounds.w, e.bounds.h));
    if !e.visible { parts.push("hidden".into()); }
    if e.disabled == Some(true) { parts.push("disabled".into()); }
    if e.focused == Some(true) { parts.push("focused".into()); }
    if e.checked == Some(true) { parts.push("checked".into()); }
    if e.selected == Some(true) { parts.push("selected".into()); }
    if e.expanded == Some(true) { parts.push("expanded".into()); }
    parts.join(" ")
}
