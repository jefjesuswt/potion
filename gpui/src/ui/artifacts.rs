//! Artifacts (bottom menu): a gallery of the web pages agents published, and a viewer that shows one
//! full size in its own browser, apart from the session's shared browser (docs/features/browser.md).
use crate::i18n::tr;
use crate::protocol::browser::Artifact;
use crate::state::app_state::AppState;
use crate::state::artifacts_state::key_of;
use crate::theme::theme_colors;
use crate::ui::panel::screen::{render_screen, Screen, ScreenHost};
use crate::ui::phase4_layout::{empty_state, page_header};
use crate::ui::sidebar_state::ago_phrase;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, img, px, Context, FontWeight, InteractiveElement, IntoElement, ObjectFit, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, StyledImage,
};

pub trait ArtifactsHost: ScreenHost {
    /// Opens the viewer on that artifact.
    fn on_view_artifact(&mut self, project_dir: String, name: String, cx: &mut Context<Self>);
    /// Back to the gallery.
    fn on_close_artifact(&mut self, cx: &mut Context<Self>);
    /// Sends it to its project's shared browser (latest session, Browser panel).
    fn on_open_artifact_in_browser(&mut self, project_dir: String, name: String, cx: &mut Context<Self>);
}

/// Last path segment of a project folder, as the sidebar shows it.
pub fn project_name(dir: &str) -> &str {
    dir.trim_end_matches('/').rsplit('/').next().unwrap_or(dir)
}

fn card_key(a: &Artifact) -> String {
    format!("{}/{}", project_name(&a.project_dir), a.name)
}

pub fn render_artifacts_area<V: ArtifactsHost>(state: &AppState, now: i64, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let lib = &state.artifacts;
    let body = if lib.library.is_empty() {
        let title = if lib.loading { tr("Loading artifacts…") } else { tr("No artifacts yet") };
        empty_state(
            "artifacts_empty",
            title,
            tr("Agents publish web pages with artifact_publish. They show up here and open in the session's browser."),
            state.dark_mode,
        )
        .into_any_element()
    } else {
        div()
            .id("artifacts_grid")
            .flex()
            .flex_wrap()
            .gap(px(20.0))
            .children(lib.library.iter().map(|a| artifact_card(a, state, now, cx)))
            .into_any_element()
    };
    div()
        .size_full()
        .bg(c.bg)
        .text_color(c.fg)
        .flex()
        .flex_col()
        .child(page_header(tr("Artifacts"), Some(tr("Web pages your agents published")), state.dark_mode))
        .child(div().id("artifacts_scroll").flex_1().min_h_0().overflow_y_scroll().px(px(32.0)).pb(px(24.0)).child(body))
}

fn artifact_card<V: ArtifactsHost>(a: &Artifact, state: &AppState, now: i64, cx: &mut Context<V>) -> impl IntoElement + use<V> {
    let c = theme_colors(state.dark_mode);
    let (dir, name) = (a.project_dir.clone(), a.name.clone());
    let thumb = state.artifacts.thumbs.get(&key_of(a)).map(|(_, image)| image.clone());
    let when = a.versions.last().map(|v| ago_phrase(v.created_at, now)).unwrap_or_default();
    div()
        .id(SharedString::from(format!("artifact_card:{}", card_key(a))))
        .w(px(320.0))
        .flex_none()
        .rounded(px(14.0))
        .overflow_hidden()
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .cursor_pointer()
        .hover(move |d| d.border_color(c.muted))
        .on_click(cx.listener(move |v, _, _, cx| v.on_view_artifact(dir.clone(), name.clone(), cx)))
        .child(
            // The image paints over the card's clip, so it carries the card's top corners itself.
            div().h(px(190.0)).rounded_t(px(13.0)).bg(c.surface3).flex().items_center().justify_center().child(match thumb {
                Some(image) => img(image).size_full().rounded_t(px(13.0)).object_fit(ObjectFit::Cover).into_any_element(),
                None => div().text_xs().text_color(c.muted).child(Label::new(tr("No preview yet"))).into_any_element(),
            }),
        )
        .child(
            div()
                .px(px(14.0))
                .py(px(10.0))
                .flex()
                .flex_col()
                .gap(px(2.0))
                .child(Label::new(a.title.clone()).font_weight(FontWeight::MEDIUM))
                .child(Label::new(format!("v{} · {} · {when}", a.latest, project_name(&a.project_dir))).text_xs().text_color(c.muted)),
        )
}

/// One artifact, full size: header (title, version, actions) and the live page.
pub fn render_artifact_view<V: ArtifactsHost>(host: &V, state: &AppState, project_dir: &str, name: &str, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let key = (project_dir.to_string(), name.to_string());
    let artifact = state.artifacts.find(&key);
    let title = artifact.map_or(name.to_string(), |a| a.title.clone());
    let sub = artifact.map(|a| format!("v{} · {}", a.latest, project_name(&a.project_dir))).unwrap_or_default();
    let viewer = &state.artifacts.viewer;
    let running = viewer.state.as_ref().is_some_and(|s| s.running);
    let (dir, nm) = (project_dir.to_string(), name.to_string());
    let has_session = state.sessions.iter().any(|s| s.project_dir == project_dir);

    let header = div()
        .flex()
        .items_center()
        .gap(px(10.0))
        .px(px(24.0))
        .h(px(56.0))
        .flex_none()
        .border_b_1()
        .border_color(c.border)
        .child(Label::new(title).font_weight(FontWeight::SEMIBOLD))
        .child(div().flex_1().text_xs().text_color(c.muted).child(Label::new(sub)))
        .children(has_session.then(|| {
            Button::new("artifact_open_in_browser")
                .ghost()
                .label(tr("Open in browser"))
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_artifact_in_browser(dir.clone(), nm.clone(), cx)))
        }))
        .child(Button::new("artifact_close").ghost().label("✕").on_click(cx.listener(|v, _, _, cx| v.on_close_artifact(cx))));

    // The screen is laid out as soon as the viewer runs: its size is what asks the hub for frames.
    let waiting = (!running || viewer.frame.is_none()).then(|| {
        let msg = viewer.error.clone().unwrap_or_else(|| tr("Opening…").to_string());
        div().absolute().size_full().flex().items_center().justify_center().text_sm().text_color(c.muted).child(Label::new(msg))
    });
    let body = div()
        .relative()
        .size_full()
        .children(running.then(|| render_screen(host, Screen::Viewer, viewer.frame.as_ref(), cx)))
        .children(waiting);
    div().size_full().bg(c.bg).flex().flex_col().child(header).child(div().flex_1().min_h_0().bg(c.surface2).child(body))
}
