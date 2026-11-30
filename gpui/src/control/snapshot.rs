//! Converts GPUI `test_support` snapshots into protocol `ElementNode`s.
use super::protocol::{ElementBounds, ElementNode};
use gpui_kit::base::test_support::{self, ElementSnapshot};
use gpui_kit::test::TestQueryExt;
use gpui_kit::{ElementId, Window};
use std::collections::HashMap;
use std::panic::{catch_unwind, AssertUnwindSafe};

/// Collects all elements registered via `test_support()` in deterministic layout order.
pub fn collect_elements(window: &Window) -> Vec<ElementNode> {
    let raw = window.elements();
    // `snapshots` skips semantic_owner resolution (used by Input/Textarea frames);
    // enrich via `find_all` per distinct leaf id so value/label/focused show up on the frame id.
    let mut enriched: HashMap<Vec<ElementId>, ElementSnapshot> = HashMap::new();
    let mut seen_leaf: Vec<ElementId> = Vec::new();
    for snap in &raw {
        if let Some(leaf) = snap.path().last() {
            if !seen_leaf.contains(leaf) {
                seen_leaf.push(leaf.clone());
                if let Ok(resolved) =
                    catch_unwind(AssertUnwindSafe(|| test_support::find_all(window, &[], leaf)))
                {
                    for item in resolved {
                        enriched.insert(item.path().to_vec(), item);
                    }
                }
            }
        }
    }
    raw.iter()
        .map(|snap| snapshot_to_node(enriched.get(snap.path()).unwrap_or(snap)))
        .collect()
}

fn snapshot_to_node(snap: &ElementSnapshot) -> ElementNode {
    let path: Vec<String> = snap.path().iter().map(ToString::to_string).collect();
    let id = path.last().cloned().unwrap_or_default();
    let b = snap.bounds();
    // `ElementSnapshot::focused()` panics if an element exposes Action::Focus without track_focus.
    let focused = catch_unwind(AssertUnwindSafe(|| snap.focused())).ok().flatten();
    ElementNode {
        id,
        path,
        label: snap.label().map(str::to_owned),
        role: snap.role().map(|r| format!("{r:?}")),
        bounds: ElementBounds {
            x: f32::from(b.origin.x),
            y: f32::from(b.origin.y),
            w: f32::from(b.size.width),
            h: f32::from(b.size.height),
        },
        visible: snap.visible(),
        value: snap.value().map(str::to_owned),
        checked: snap.checked(),
        selected: snap.selected(),
        expanded: snap.expanded(),
        disabled: snap.disabled(),
        focused,
    }
}
