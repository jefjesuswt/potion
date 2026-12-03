//! New loose session screen: pick an installed runtime and a folder, then send the first message
//! (`docs/features/sesiones.md`, state 6). Reuses `new_chat::render_folder_picker` and `composer::render_composer`.
use super::loose::runtime_badge;
use crate::i18n::tr;
use crate::protocol::loose::{LooseRuntime, LooseRuntimeInfo};
use crate::protocol::models::{PermissionMode, SessionSettings};
use crate::protocol::persona::{ModelOption, CLAUDE};
use crate::theme::theme_colors;
use crate::ui::chat::composer::{render_composer, ComposerHost};
use crate::ui::chat::environment_chip::environment_label;
use crate::ui::chat::new_chat::{render_folder_picker, NewChatDraft, NewChatHost};
use crate::ui::kit::{
    empty_hint, loading, page, page_header, page_scroll, section_label, segment, spinner_ring,
    PillSize, SegmentLook,
};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, FontWeight, IntoElement, ParentElement, SharedString, Styled,
};

/// The runtime picker of "New session" (the rest of the page is the shell's composer and folder picker).
pub trait NewLooseHost: Sized + 'static {
    fn on_select_new_loose_runtime(&mut self, runtime: LooseRuntime, cx: &mut Context<Self>);
}

#[allow(clippy::too_many_arguments)]
pub fn render_new_loose_session<V: NewLooseHost + NewChatHost + ComposerHost>(
    host: &V,
    runtimes: &[LooseRuntimeInfo],
    runtimes_loaded: bool,
    selected_runtime: Option<LooseRuntime>,
    draft: &NewChatDraft<'_>,
    models: &[ModelOption],
    footer_width: f32,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let effective_rt = selected_runtime.or_else(|| runtimes.first().map(|r| r.runtime));

    let header = page_header(
        tr("New session"),
        Some(tr("Start a session without a persona")),
        c,
    )
    .children(effective_rt.map(|rt| runtime_badge(rt, PillSize::Small, c)));

    let runtime_picker = if !runtimes_loaded && runtimes.is_empty() {
        div()
            .flex()
            .items_center()
            .gap(px(8.0))
            .child(spinner_ring("loose_new_rt_spinner", 16.0, c.muted))
            .child(loading(Some(tr("Checking installed runtimes…")), c))
    } else if runtimes.is_empty() {
        div().child(empty_hint(tr("No runtimes installed on this machine."), c))
    } else {
        div()
            .w_full()
            .flex()
            .flex_col()
            .gap(px(8.0))
            .child(section_label(tr("Runtime"), true, c).pl(px(4.0)))
            .child(
                div()
                    .flex()
                    .flex_wrap()
                    .gap(px(6.0))
                    .children(runtimes.iter().map(|info| {
                        let rt = info.runtime;
                        let id = SharedString::from(format!("loose_pick_runtime_{}", rt.as_str()));
                        segment(
                            id,
                            info.name.clone(),
                            effective_rt == Some(rt),
                            SegmentLook::Filled,
                            None,
                        )
                        .on_click(cx.listener(move |v, _, _, cx| {
                            v.on_select_new_loose_runtime(rt, cx);
                        }))
                    })),
            )
    };

    let body = page_scroll("loose_new_scroll")
        .items_center()
        .px(px(24.0))
        .py(px(24.0))
        .child(
            div()
                .w_full()
                .max_w(px(420.0))
                .flex()
                .flex_col()
                .items_center()
                .gap(px(14.0))
                .child(
                    Label::new(tr("What are we working on?"))
                        .font_weight(FontWeight::MEDIUM)
                        .text_color(c.fg),
                )
                .child(runtime_picker)
                .child(render_folder_picker(draft, c, cx)),
        );

    let settings = draft.settings.cloned().unwrap_or(SessionSettings {
        model: "default".to_string(),
        effort: None,
        permission_mode: PermissionMode::Default,
    });
    let runtime_str = effective_rt.map(LooseRuntime::as_str).unwrap_or(CLAUDE);
    let env = environment_label(draft.project_dir, None);

    page(c).child(header).child(body).child(render_composer(
        host,
        &settings,
        models,
        runtime_str,
        0,
        None,
        Some(&env),
        footer_width,
        dark,
        cx,
    ))
}
