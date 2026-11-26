//! Artifacts page (bottom menu): the web pages agents published, in every project; "Open" shows one
//! in that project's browser panel (docs/features/browser.md).
use crate::i18n::tr;
use crate::protocol::browser::Artifact;
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::phase4_layout::{empty_state, page_header};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, StatefulInteractiveElement,
    Styled,
};

pub trait ArtifactsHost: Sized + 'static {
    fn on_open_artifact(&mut self, project_dir: String, name: String, cx: &mut Context<Self>);
}

/// Last path segment of a project folder, as the sidebar shows it.
pub fn project_name(dir: &str) -> &str {
    dir.trim_end_matches('/').rsplit('/').next().unwrap_or(dir)
}

pub fn render_artifacts_area<V: ArtifactsHost>(host: &V, state: &AppState, cx: &mut Context<V>) -> impl IntoElement {
    let _ = host;
    let c = theme_colors(state.dark_mode);
    let pane = &state.panel.browser;
    let body = if pane.library.is_empty() {
        let title = if pane.library_loading { tr("Loading artifacts…") } else { tr("No artifacts yet") };
        empty_state(
            "artifacts_empty",
            title,
            tr("Agents publish web pages with artifact_publish. They show up here and open in the session's browser."),
            state.dark_mode,
        )
        .into_any_element()
    } else {
        div()
            .id("artifacts_list")
            .flex()
            .flex_col()
            .gap(px(8.0))
            .children(pane.library.iter().map(|a| artifact_row(a, state, cx)))
            .into_any_element()
    };

    div()
        .size_full()
        .bg(c.bg)
        .text_color(c.fg)
        .flex()
        .flex_col()
        .child(page_header(tr("Artifacts"), Some(tr("Web pages your agents published")), state.dark_mode))
        .child(div().id("artifacts_scroll").flex_1().min_h_0().overflow_y_scroll().px(px(32.0)).pb(px(16.0)).child(body))
}

fn artifact_row<V: ArtifactsHost>(a: &Artifact, state: &AppState, cx: &mut Context<V>) -> impl IntoElement + use<V> {
    let c = theme_colors(state.dark_mode);
    let (dir, name) = (a.project_dir.clone(), a.name.clone());
    let key = format!("{}/{}", project_name(&a.project_dir), a.name);
    div()
        .id(SharedString::from(format!("artifact_row:{key}")))
        .flex()
        .items_center()
        .gap(px(12.0))
        .px(px(14.0))
        .py(px(10.0))
        .rounded(px(12.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .child(
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap(px(2.0))
                .child(Label::new(a.title.clone()).font_weight(FontWeight::MEDIUM))
                .child(Label::new(format!("{} · v{} · {}", a.name, a.latest, project_name(&a.project_dir))).text_xs().text_color(c.muted)),
        )
        .child(
            Button::new(SharedString::from(format!("artifact_open:{key}")))
                .ghost()
                .label(tr("Open"))
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_artifact(dir.clone(), name.clone(), cx))),
        )
}
