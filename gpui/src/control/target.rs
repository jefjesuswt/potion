//! How a target picks elements. Same syntax as `skills/verify-potion-android` so both skills read alike:
//! - `sidebar_plus`: the element's id (its test tag), exact.
//! - `=Buscar`: exact accessible label or value. For inputs, whose ids are generated per run.
//! - `~Busc`: label or value contains the text.
//! Label and text targets only look at visible elements: you aim at what is on screen.
use super::protocol::ElementNode;

pub fn matches(e: &ElementNode, target: &str) -> bool {
    let has = |f: &dyn Fn(&str) -> bool| e.label.as_deref().is_some_and(f) || e.value.as_deref().is_some_and(f);
    if let Some(text) = target.strip_prefix('=') {
        e.visible && has(&|s| s == text)
    } else if let Some(text) = target.strip_prefix('~') {
        e.visible && has(&|s| s.contains(text))
    } else {
        e.id == target
    }
}
