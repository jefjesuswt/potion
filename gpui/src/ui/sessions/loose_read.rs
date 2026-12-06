//! Read-only loose session history view with continue/fork/warning footer
//! (`docs/features/sesiones.md`, states 3 & 5).
use super::loose::{machine_badge, runtime_badge, short_folder, LooseSessionsHost};
use crate::protocol::nodes::NodeSummary;
use crate::state::nodes_state::{machine_of, offline_composer_text};
use crate::i18n::tr;
use crate::protocol::loose::{LooseContinueMode, LooseHistoryMessage, LooseMessageRole};
use crate::state::loose_state::LooseReadState;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::chat::permission_row::column;
use crate::ui::kit::{
    agent_bubble, banner, empty_hint, icon_button, loading, page, page_column, page_scroll, pill,
    pill_button, spinner_ring, user_bubble, IconFill, PillSize, PillVariant, Tone, READING_WIDTH,
};
use crate::ui::markdown::markdown;
use crate::ui::sidebar_state::session_label;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::component::Disableable;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

pub fn render_loose_read<V: LooseSessionsHost>(
    read: &LooseReadState,
    nodes: &[NodeSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let session = &read.session;
    let folder = short_folder(&session.project_dir);
    let folder_meta = match session.git_branch.as_deref().filter(|b| !b.is_empty()) {
        Some(branch) => format!("{folder} · {branch}"),
        None => folder,
    };

    let header = div()
        .id("loose_read_header")
        .flex()
        .items_center()
        .gap(px(10.0))
        .px(px(24.0))
        .h(px(64.0))
        .flex_none()
        .border_b_1()
        .border_color(c.border)
        .child(
            icon_button("loose_read_back", "back", 32.0, IconFill::Ghost, false, c)
                .on_click(cx.listener(|v, _, _, cx| v.on_back_to_loose_list(cx))),
        )
        .child(runtime_badge(session.runtime, PillSize::Small, c))
        .children(machine_badge(session.node_id.as_deref(), nodes, c))
        .child(
            div()
                .flex_1()
                .min_w_0()
                .truncate()
                .child(Label::new(session_label(&session.title)).font_weight(FontWeight::MEDIUM).text_color(c.fg)),
        )
        .child(div().flex_none().child(Label::new(folder_meta).text_color(c.muted)))
        .test_support();

    let feed_body: AnyElement = if read.loading {
        div()
            .py(px(32.0))
            .flex()
            .items_center()
            .justify_center()
            .gap(px(8.0))
            .child(spinner_ring("loose_history_spinner", 16.0, c.muted))
            .child(loading(Some(tr("Loading history…")), c))
            .into_any_element()
    } else if let Some(err) = &read.error {
        banner(Tone::Err, "wifi-off", Label::new(err.clone()), c).into_any_element()
    } else if let Some(history) = &read.history {
        let partial_notice = (history.partial == Some(true)).then(|| {
            div()
                .id("loose_partial_notice")
                .w_full()
                .child(banner(
                    Tone::Info,
                    "file",
                    Label::new(tr("Only a preview is available for this runtime; the full history is not shown here.")),
                    c,
                ))
                .test_support()
        });
        let empty = history.messages.is_empty().then(|| {
            div()
                .py(px(32.0))
                .text_center()
                .child(empty_hint(tr("No messages in this session."), c))
        });
        column()
            .children(partial_notice)
            .children(empty)
            .children(history.messages.iter().enumerate().map(|(ix, m)| render_message(ix, m, c)))
            .into_any_element()
    } else {
        div().into_any_element()
    };

    let feed = page_scroll("loose_read_scroll")
        .items_center()
        .px(px(24.0))
        .py(px(20.0))
        .child(feed_body);

    // On a machine that is off there is nothing to continue: say so instead of the footer (state 7).
    let machine = machine_of(session.node_id.as_deref(), nodes);
    let footer = if machine.online {
        render_footer(read, c, cx).into_any_element()
    } else {
        div()
            .id("loose_offline_note")
            .px(px(24.0))
            .py(px(12.0))
            .flex()
            .justify_center()
            .child(banner(Tone::Warn, "wifi-off", Label::new(offline_composer_text(&machine.name)), c).max_w(px(READING_WIDTH)))
            .test_support()
            .into_any_element()
    };
    page(c).child(header).child(feed).child(footer)
}

fn render_message(idx: usize, msg: &LooseHistoryMessage, c: PotionColors) -> AnyElement {
    match msg.role {
        LooseMessageRole::User => {
            user_bubble(Label::new(msg.text.clone()).text_color(c.on_bubble_me), 620.0, c)
                .into_any_element()
        }
        LooseMessageRole::Assistant => {
            let md_id = format!("loose_md_{idx}");
            agent_bubble(markdown(md_id, msg.text.clone()), false, c).into_any_element()
        }
        LooseMessageRole::System => div()
            .w_full()
            .text_center()
            .child(Label::new(msg.text.clone()).text_color(c.muted))
            .into_any_element(),
    }
}

fn render_footer<V: LooseSessionsHost>(
    read: &LooseReadState,
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let session = &read.session;
    let runtime = session.runtime;
    let sid = session.id.clone();
    let in_use = session.in_use == Some(true);

    let err_banner = read.continue_error.as_ref().map(|err| {
        let display = if err.contains("Project folder not found") {
            format!("{} — {err}", tr("Folder missing"))
        } else {
            err.clone()
        };
        banner(Tone::Err, "wifi-off", Label::new(display), c)
    });

    let controls: AnyElement = if session.can_fork {
        let label = if read.continuing {
            tr("Creating copy…")
        } else {
            tr("Continue in a copy")
        };
        div()
            .w_full()
            .flex()
            .flex_col()
            .items_center()
            .gap(px(6.0))
            .child(
                pill_button("loose_continue_fork", label, PillVariant::Primary)
                    .px(px(20.0))
                    .disabled(read.continuing)
                    .on_click(cx.listener(move |v, _, _, cx| {
                        v.on_continue_loose_session(runtime, sid.clone(), LooseContinueMode::Fork, cx);
                    })),
            )
            .child(
                div()
                    .text_center()
                    .child(
                        Label::new(tr("The original stays as it is; you can keep using it in its app."))
                            .text_color(c.muted),
                    ),
            )
            .into_any_element()
    } else if read.read_only_dismissed {
        div()
            .w_full()
            .flex()
            .items_center()
            .justify_between()
            .gap(px(12.0))
            .child(Label::new(tr("Reading in read-only mode.")).text_color(c.muted))
            .child(
                pill_button("loose_continue_here", tr("Continue here"), PillVariant::Outline)
                    .disabled(read.continuing)
                    .on_click(cx.listener(move |v, _, _, cx| {
                        v.on_continue_loose_session(runtime, sid.clone(), LooseContinueMode::Here, cx);
                    })),
            )
            .into_any_element()
    } else {
        // State 5: runtime cannot fork (e.g. Antigravity); stronger tone + border + badge when `inUse`.
        let tone = if in_use { Tone::Err } else { Tone::Warn };
        let warning_text = tr(
            "This session may be open in another app. Writing here and there at once can mix the conversation.",
        );
        let warning = div()
            .id("loose_in_use_warning")
            .w_full()
            .rounded(px(16.0))
            .when(in_use, |d| d.border_1().border_color(c.err))
            .child(
                banner(tone, "shield", Label::new(warning_text), c)
                    .children(in_use.then(|| pill(tr("In use"), Tone::Err, PillSize::Small, c))),
            )
            .test_support();
        let continue_variant = if in_use { PillVariant::Danger } else { PillVariant::Primary };
        let continue_label = if read.continuing {
            tr("Opening…")
        } else {
            tr("Continue here")
        };
        div()
            .w_full()
            .flex()
            .flex_col()
            .gap(px(10.0))
            .child(warning)
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_center()
                    .gap(px(8.0))
                    .child(
                        pill_button("loose_continue_here", continue_label, continue_variant)
                            .px(px(18.0))
                            .disabled(read.continuing)
                            .on_click(cx.listener(move |v, _, _, cx| {
                                v.on_continue_loose_session(
                                    runtime,
                                    sid.clone(),
                                    LooseContinueMode::Here,
                                    cx,
                                );
                            })),
                    )
                    .child(
                        pill_button("loose_just_read", tr("Just read"), PillVariant::Ghost)
                            .px(px(16.0))
                            .on_click(cx.listener(|v, _, _, cx| v.on_loose_just_read(cx))),
                    ),
            )
            .into_any_element()
    };

    div()
        .flex_none()
        .border_t_1()
        .border_color(c.border)
        .px(px(24.0))
        .py(px(14.0))
        .flex()
        .justify_center()
        .child(
            page_column(READING_WIDTH)
                .gap(px(10.0))
                .children(err_banner)
                .child(controls),
        )
}
