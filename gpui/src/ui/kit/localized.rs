//! Translated placeholders that follow the language. An input made with `localized_input` (or passed to
//! `localize`) remembers its `tr` key, and `relocalize_placeholders` re-applies every live one after a
//! language change, so no screen keeps a second list of its placeholders to refresh by hand.
use crate::i18n::tr;
use gpui_kit::component::input::{InputState, TextareaState};
use gpui_kit::{App, AppContext, Context, Entity, EntityId, Global, SharedString, Window};

/// A text control whose placeholder can change after it's built.
pub trait Placeholder: Sized + 'static {
    fn put_placeholder(&mut self, text: SharedString, window: &mut Window, cx: &mut Context<Self>);
}

impl Placeholder for InputState {
    fn put_placeholder(&mut self, text: SharedString, window: &mut Window, cx: &mut Context<Self>) {
        self.set_placeholder(text, window, cx);
    }
}

impl Placeholder for TextareaState {
    fn put_placeholder(&mut self, text: SharedString, window: &mut Window, cx: &mut Context<Self>) {
        self.set_placeholder(text, window, cx);
    }
}

/// Re-applies one placeholder; `false` once its input is gone.
type Apply = Box<dyn Fn(&mut Window, &mut App) -> bool>;

#[derive(Default)]
struct LocalizedPlaceholders {
    entries: Vec<(EntityId, Apply)>,
}

impl Global for LocalizedPlaceholders {}

/// A single-line input whose placeholder is `tr(key)` in the current language.
pub fn localized_input(window: &mut Window, cx: &mut App, key: &'static str) -> Entity<InputState> {
    let entity = cx.new(|cx| InputState::new(window, cx));
    localize(entity, key, window, cx)
}

/// A multi-line input whose placeholder is `tr(key)` in the current language.
pub fn localized_textarea(window: &mut Window, cx: &mut App, key: &'static str, rows: usize) -> Entity<TextareaState> {
    let entity = cx.new(|cx| TextareaState::new(window, cx).rows(rows));
    localize(entity, key, window, cx)
}

/// Gives an input built elsewhere (with its own options) the translated placeholder `tr(key)`.
pub fn localize<T: Placeholder>(entity: Entity<T>, key: &'static str, window: &mut Window, cx: &mut App) -> Entity<T> {
    localize_with(&entity, move || tr(key).into(), window, cx);
    entity
}

/// Like `localize` for a computed text (e.g. "Option 2"). Calling it again on the same input replaces the text.
pub fn localize_with<T: Placeholder>(
    entity: &Entity<T>,
    text: impl Fn() -> SharedString + 'static,
    window: &mut Window,
    cx: &mut App,
) {
    let weak = entity.downgrade();
    let apply: Apply = Box::new(move |window, cx| match weak.upgrade() {
        Some(entity) => {
            let next = text();
            entity.update(cx, |s, cx| s.put_placeholder(next, window, cx));
            true
        }
        None => false,
    });
    apply(window, cx);
    let id = entity.entity_id();
    let registry = cx.default_global::<LocalizedPlaceholders>();
    registry.entries.retain(|(other, _)| *other != id);
    registry.entries.push((id, apply));
}

/// Re-translates every live placeholder (after `i18n::set_lang`) and forgets inputs that were dropped.
pub fn relocalize_placeholders(window: &mut Window, cx: &mut App) {
    let mut entries = std::mem::take(&mut cx.default_global::<LocalizedPlaceholders>().entries);
    entries.retain(|(_, apply)| apply(window, cx));
    let registry = cx.default_global::<LocalizedPlaceholders>();
    entries.append(&mut registry.entries);
    registry.entries = entries;
}
