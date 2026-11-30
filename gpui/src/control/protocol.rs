//! Wire protocol, element resolution, and pure validation for the GPUI control port.
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashSet;

pub const DEFAULT_WAIT_TIMEOUT_MS: u64 = 5_000;

fn default_wait_timeout_ms() -> u64 {
    DEFAULT_WAIT_TIMEOUT_MS
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WaitState {
    Present,
    #[default]
    Visible,
    Absent,
}

impl WaitState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Present => "present",
            Self::Visible => "visible",
            Self::Absent => "absent",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
pub enum ControlCommand {
    Ping,
    Tree {
        #[serde(default)]
        visible_only: bool,
    },
    Click {
        id: String,
        #[serde(default)]
        index: Option<usize>,
    },
    Hover {
        id: String,
        #[serde(default)]
        index: Option<usize>,
    },
    Type {
        text: String,
    },
    Key {
        keys: String,
    },
    Scroll {
        id: String,
        dy: f32,
        #[serde(default)]
        index: Option<usize>,
    },
    Wait {
        id: String,
        #[serde(default)]
        state: WaitState,
        #[serde(default = "default_wait_timeout_ms")]
        timeout_ms: u64,
    },
    Text {
        id: String,
        #[serde(default)]
        index: Option<usize>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct ElementBounds {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ElementNode {
    pub id: String,
    pub path: Vec<String>,
    pub label: Option<String>,
    pub role: Option<String>,
    pub bounds: ElementBounds,
    pub visible: bool,
    pub value: Option<String>,
    pub checked: Option<bool>,
    pub selected: Option<bool>,
    pub expanded: Option<bool>,
    pub disabled: Option<bool>,
    pub focused: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ControlResponse {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(flatten)]
    pub data: Map<String, Value>,
}

impl ControlResponse {
    pub fn ok(payload: impl Serialize) -> Self {
        let data = match serde_json::to_value(payload) {
            Ok(Value::Object(map)) => map,
            _ => Map::new(),
        };
        Self { ok: true, error: None, data }
    }

    pub fn err(message: impl Into<String>) -> Self {
        Self { ok: false, error: Some(message.into()), data: Map::new() }
    }
}

/// Parses one JSON-line request into a typed command, returning an actionable error on failure.
pub fn parse_command(line: &str) -> Result<ControlCommand, String> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return Err(
            "Empty request. Send one JSON command per line, e.g. {\"cmd\":\"ping\"}.".into(),
        );
    }
    serde_json::from_str::<ControlCommand>(trimmed).map_err(|err| {
        format!(
            "Invalid command JSON: {err}. Expected one of: ping, tree, click, hover, type, key, scroll, wait, text."
        )
    })
}

/// Center point `(x, y)` of an element's bounding box in window coordinates.
pub fn bounds_center(bounds: &ElementBounds) -> (f32, f32) {
    (bounds.x + bounds.w / 2.0, bounds.y + bounds.h / 2.0)
}

/// Formats an element path for readable error messages.
pub fn format_path(path: &[String]) -> String {
    path.join("/")
}

/// Resolves an element by `id` and optional `index`, explaining missing or ambiguous matches.
pub fn resolve_element<'a>(
    elements: &'a [ElementNode],
    id: &str,
    index: Option<usize>,
) -> Result<&'a ElementNode, String> {
    let matches: Vec<&ElementNode> = elements.iter().filter(|e| super::target::matches(e, id)).collect();
    if matches.is_empty() {
        let suggestions = closest_visible_ids(elements, id, 5);
        if suggestions.is_empty() {
            return Err(format!(
                "Element \"{id}\" not found (no visible elements registered). Run 'potion-ctl tree' to inspect the window."
            ));
        }
        return Err(format!(
            "Element \"{id}\" not found. Closest visible ids: {}. Run 'potion-ctl tree --visible' to list all visible elements.",
            suggestions.join(", ")
        ));
    }

    if matches.len() == 1 {
        return match index {
            None | Some(0) => Ok(matches[0]),
            Some(i) => Err(format!(
                "Index {i} out of range for \"{id}\" (only 1 match at index 0: {}).",
                format_path(&matches[0].path)
            )),
        };
    }

    match index {
        Some(i) if i < matches.len() => Ok(matches[i]),
        Some(i) => Err(format!(
            "Index {i} out of range for \"{id}\" ({} matches, valid indices: 0..{}).",
            matches.len(),
            matches.len()
        )),
        None => {
            let paths = matches
                .iter()
                .enumerate()
                .map(|(i, e)| format!("[{i}] {}", format_path(&e.path)))
                .collect::<Vec<_>>()
                .join(", ");
            Err(format!(
                "Element \"{id}\" is ambiguous ({} matches): {paths}. Pass --index <n> to choose one.",
                matches.len()
            ))
        }
    }
}

/// Checks that an element is enabled and visible with positive bounds, returning its center.
pub fn check_clickable(elem: &ElementNode) -> Result<(f32, f32), String> {
    if elem.disabled == Some(true) {
        return Err(format!(
            "Element \"{}\" ({}) is disabled and cannot be clicked.",
            elem.id,
            format_path(&elem.path)
        ));
    }
    check_visible(elem)
}

/// Checks that an element is visible with positive bounds, returning its center.
pub fn check_visible(elem: &ElementNode) -> Result<(f32, f32), String> {
    if !elem.visible || elem.bounds.w <= 0.0 || elem.bounds.h <= 0.0 {
        return Err(format!(
            "Element \"{}\" ({}) is not visible (bounds: x={:.1}, y={:.1}, w={:.1}, h={:.1}). Scroll it into view or inspect with 'potion-ctl tree'.",
            elem.id,
            format_path(&elem.path),
            elem.bounds.x,
            elem.bounds.y,
            elem.bounds.w,
            elem.bounds.h,
        ));
    }
    Ok(bounds_center(&elem.bounds))
}

/// Evaluates whether a `wait` condition holds on the current element tree.
pub fn wait_satisfied(elements: &[ElementNode], id: &str, state: WaitState) -> bool {
    match state {
        WaitState::Present => elements.iter().any(|e| e.id == id),
        WaitState::Visible => elements.iter().any(|e| e.id == id && e.visible),
        WaitState::Absent => !elements.iter().any(|e| e.id == id),
    }
}

/// Returns up to `limit` distinct visible element ids ranked by similarity to `target`.
pub fn closest_visible_ids(elements: &[ElementNode], target: &str, limit: usize) -> Vec<String> {
    if limit == 0 {
        return Vec::new();
    }
    let target_lc = target.to_ascii_lowercase();
    let mut seen = HashSet::new();
    let mut scored: Vec<(u8, usize, usize, String)> = Vec::new();

    for elem in elements.iter().filter(|e| e.visible && !e.id.is_empty()) {
        if !seen.insert(elem.id.as_str()) {
            continue;
        }
        let cand_lc = elem.id.to_ascii_lowercase();
        let contains = if !target_lc.is_empty()
            && (cand_lc.contains(&target_lc) || target_lc.contains(&cand_lc))
        {
            0
        } else {
            1
        };
        let dist = levenshtein(&target_lc, &cand_lc);
        let len_diff = target_lc.len().abs_diff(cand_lc.len());
        scored.push((contains, dist, len_diff, elem.id.clone()));
    }

    scored.sort_by(|a, b| (a.0, a.1, a.2, &a.3).cmp(&(b.0, b.1, b.2, &b.3)));
    scored.into_iter().take(limit).map(|(_, _, _, id)| id).collect()
}

fn levenshtein(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    if a.is_empty() {
        return b.len();
    }
    if b.is_empty() {
        return a.len();
    }
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut curr = vec![0; b.len() + 1];
    for (i, &ca) in a.iter().enumerate() {
        curr[0] = i + 1;
        for (j, &cb) in b.iter().enumerate() {
            let cost = usize::from(ca != cb);
            curr[j + 1] = (prev[j + 1] + 1).min(curr[j] + 1).min(prev[j] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    prev[b.len()]
}
