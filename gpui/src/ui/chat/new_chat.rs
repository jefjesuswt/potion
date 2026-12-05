//! New chat welcome & folder selector (Compose `NewChatScreen` + `EnvironmentPicker`).
use crate::i18n::tr;
use crate::protocol::models::SessionSettings;
use crate::protocol::persona::PersonaSummary;
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use crate::ui::kit::{card, list_row, row_text, Density};
use crate::ui::mascot::persona_mascot;
use crate::ui::sidebar_state::role_label;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

/// Draft folder and settings chosen before the first message creates the session.
#[derive(Default)]
pub struct NewChatDraft<'a> {
    pub project_dir: Option<&'a str>,
    pub settings: Option<&'a SessionSettings>,
    pub recent_folders: &'a [String],
    /// «Browse folders…» opens this computer's own folder picker: only offered when the session runs here.
    pub local_browse: bool,
}

pub trait NewChatHost: Sized + 'static {
    fn on_select_new_chat_folder(&mut self, dir: Option<String>, cx: &mut Context<Self>);
    fn on_browse_new_chat_folder(&mut self, cx: &mut Context<Self>);
}

/// Opens the system folder picker and hands the chosen folder to `on_pick` (new chat, new debate).
pub fn browse_folder<V: 'static>(cx: &mut Context<V>, on_pick: impl FnOnce(&mut V, String, &mut Context<V>) + 'static) {
    let rx = cx.prompt_for_paths(gpui_kit::PathPromptOptions {
        files: false,
        directories: true,
        multiple: false,
        prompt: Some(tr("Choose project folder").into()),
    });
    cx.spawn(async move |this, cx| {
        if let Ok(Ok(Some(paths))) = rx.await {
            if let Some(dir) = paths.into_iter().next() {
                let path = dir.to_string_lossy().into_owned();
                let _ = this.update(cx, |v, cx| on_pick(v, path, cx));
            }
        }
    })
    .detach();
}

/// Last path segment handling both `/` and `\` (Compose `Environment.Folder.name`).
pub fn folder_name(path: &str) -> &str {
    let trimmed = path.trim_end_matches(['/', '\\']);
    trimmed
        .rsplit(['/', '\\'])
        .next()
        .filter(|s| !s.is_empty())
        .unwrap_or(path)
}

/// Reusable folder selector card (recent folders, optional "No environment", and "Browse folders…"),
/// shared by persona new chat, loose new session (`docs/features/sesiones.md`, state 6) and new debate.
pub fn render_folder_picker<V: NewChatHost>(
    draft: &NewChatDraft<'_>,
    c: crate::theme::PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    render_folder_picker_options(draft, true, c, cx)
}

/// Folder selector card with configurable "No environment" row (`false` when a project folder is mandatory).
pub fn render_folder_picker_options<V: NewChatHost>(
    draft: &NewChatDraft<'_>,
    allow_no_env: bool,
    c: crate::theme::PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let mut folders: Vec<&str> = Vec::new();
    if let Some(sel) = draft.project_dir.filter(|d| !d.is_empty()) {
        folders.push(sel);
    }
    for dir in draft.recent_folders {
        if !folders.contains(&dir.as_str()) {
            folders.push(dir.as_str());
        }
    }

    let has_rows = !folders.is_empty() || allow_no_env;
    let folder_rows = folders.into_iter().enumerate().map(|(ix, dir)| {
        let selected = draft.project_dir == Some(dir);
        let dir_owned = dir.to_string();
        let tint = if selected { c.fg } else { c.muted };
        list_row(("new_chat_folder", ix), Density::Normal, selected, false, c)
            .on_click(cx.listener(move |v, _, _, cx| {
                v.on_select_new_chat_folder(Some(dir_owned.clone()), cx);
            }))
            .child(icon("folder", 18.0, tint))
            .child(row_text(
                Label::new(folder_name(dir).to_string()).text_color(c.fg),
                Some(div().text_color(c.muted).truncate().child(dir.to_string()).into_any_element()),
            ))
            .children(selected.then(|| icon("check", 16.0, c.fg)))
    });

    let no_env_selected = draft.project_dir.is_none();
    let no_env_row = allow_no_env.then(|| {
        list_row("new_chat_no_env", Density::Normal, no_env_selected, false, c)
            .on_click(cx.listener(|v, _, _, cx| v.on_select_new_chat_folder(None, cx)))
            .child(icon("chat", 18.0, if no_env_selected { c.fg } else { c.muted }))
            .child(row_text(
                Label::new(tr("No environment")).text_color(c.fg),
                Some(div().text_color(c.muted).child(tr("Just chat; the session is still saved")).into_any_element()),
            ))
            .children(no_env_selected.then(|| icon("check", 16.0, c.fg)))
    });

    let browse_row = draft.local_browse.then(|| {
        list_row("new_chat_browse_folder", Density::Normal, false, false, c)
            .on_click(cx.listener(|v, _, _, cx| v.on_browse_new_chat_folder(cx)))
            .child(icon("folder", 18.0, c.fg))
            .child(row_text(Label::new(tr("Browse folders…")).text_color(c.fg), None))
    });

    div()
        .w_full()
        .flex()
        .flex_col()
        .gap(px(14.0))
        .children(has_rows.then(|| {
            card(c.surface, 14.0, 6.0, true, c)
                .w_full()
                .gap(px(2.0))
                .children(folder_rows)
                .children(no_env_row)
        }))
        .children(browse_row.map(|row| card(c.surface, 14.0, 6.0, true, c).w_full().child(row)))
}

pub fn render_new_chat_welcome<V: NewChatHost>(
    persona: &PersonaSummary,
    draft: &NewChatDraft<'_>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let subtitle = format!(
        "{} · {}. {}",
        persona.name,
        role_label(&persona.role),
        tr("Same memory as always, fresh context.")
    );

    div()
        .id("new_chat_scroll")
        .flex_1()
        .min_h_0()
        .overflow_y_scroll()
        .px(px(24.0))
        .py(px(28.0))
        .flex()
        .flex_col()
        .items_center()
        .child(
            div()
                .w_full()
                .max_w(px(420.0))
                .flex()
                .flex_col()
                .items_center()
                .gap(px(14.0))
                .child(persona_mascot(persona, 72.0, dark, None))
                .child(
                    Label::new(tr("What are we working on?"))
                        .font_weight(FontWeight::MEDIUM)
                        .text_color(c.fg),
                )
                .child(
                    div()
                        .text_color(c.muted)
                        .text_center()
                        .child(subtitle),
                )
                .child(render_folder_picker(draft, c, cx)),
        )
}
