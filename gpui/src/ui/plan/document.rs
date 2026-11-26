//! The plan document (`plan_doc`): header with versions and modes, the body, and the decision bar.
use super::body::{render_compare, render_editor, render_read};
use super::status::status_pill;
use super::PlanHost;
use crate::i18n::{fill, tr};
use crate::protocol::plan::PlanReview;
use crate::state::plan_state::{PlanDoc, PlanMode, PlanState};
use crate::theme::{theme_colors, PotionColors};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::base::Disableable;
use gpui_kit::component::Sizable;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, StatefulInteractiveElement, Styled};

pub fn render_plan_document<V: PlanHost>(host: &V, plans: &PlanState, dark: bool, cx: &mut Context<V>) -> AnyElement {
    let c = theme_colors(dark);
    let Some((review, doc)) = plans.open_review() else {
        return div().into_any_element();
    };
    let body = match doc.mode {
        PlanMode::Read => render_read(host, review, doc, plans, c, cx),
        PlanMode::Compare => render_compare(review, doc, plans, c, cx),
        PlanMode::Edit => render_editor(host, c, cx),
    };
    div()
        .id("plan_doc")
        // Fills what the panel's tab row leaves, so the decision bar stays on screen.
        .flex_1()
        .min_h_0()
        .w_full()
        .flex()
        .flex_col()
        .bg(c.surface)
        .text_color(c.fg)
        .child(header(review, doc, plans.previous_version(), starts_with_heading(plans.text(&review.id, doc.shown)), c, cx))
        .child(div().id("plan_doc_scroll").flex_1().min_h_0().overflow_y_scroll().px(px(14.0)).py(px(12.0)).child(body))
        .child(decision_bar(review, doc, plans.error.as_deref(), c, cx))
        .into_any_element()
}

fn header<V: PlanHost>(review: &PlanReview, doc: &PlanDoc, previous: Option<u32>, has_heading: bool, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    let versions = review.versions.iter().map(|v| {
        let n = v.version;
        let b = Button::new(SharedString::from(format!("plan_version_{n}"))).small().rounded(px(999.0)).label(SharedString::from(format!("v{n}")));
        let b = if n == doc.shown { b.primary() } else { b.ghost() };
        b.on_click(cx.listener(move |v, _, _, cx| v.on_show_plan_version(n, cx)))
    });
    let mode_btn = |id: &'static str, label: SharedString, mode: PlanMode, enabled: bool, cx: &mut Context<V>| {
        let active = doc.mode == mode;
        let target = if active { PlanMode::Read } else { mode };
        let b = Button::new(id).small().rounded(px(999.0)).label(label).disabled(!enabled);
        let b = if active { b.primary() } else { b.outline() };
        b.on_click(cx.listener(move |v, _, w, cx| v.on_set_plan_mode(target, w, cx)))
    };
    let compare_label = previous.map(|p| fill(tr("Compare with v{}"), &[&p.to_string()])).unwrap_or_else(|| tr("Compare").to_string());
    div()
        .flex_none()
        .px(px(16.0))
        .pt(px(10.0))
        .pb(px(10.0))
        .border_b_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(10.0))
                .child(Button::new("plan_back").ghost().small().rounded(px(999.0)).label(tr("‹ Agent")).on_click(cx.listener(|v, _, _, cx| v.on_close_plan(cx))))
                .child(div().flex_1())
                .child(status_pill(review, c)),
        )
        // The plan's own heading already shows the title.
        .when(!has_heading, |d| d.child(div().text_lg().font_weight(FontWeight::BOLD).line_clamp(2).child(review.title.clone())))
        .child(
            div()
                .flex()
                .flex_wrap()
                .items_center()
                .gap(px(6.0))
                .child(Label::new(tr("Versions")).text_xs().text_color(c.muted))
                .children(versions)
                .child(div().flex_1())
                .child(mode_btn("plan_compare", compare_label.into(), PlanMode::Compare, previous.is_some(), cx))
                .child(mode_btn("plan_edit", tr("Edit").into(), PlanMode::Edit, review.status != crate::protocol::plan::PlanStatus::Approved, cx)),
        )
}

fn decision_bar<V: PlanHost>(review: &PlanReview, doc: &PlanDoc, error: Option<&str>, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    let unsent = review.unsent_comments();
    let changes = if unsent > 0 { fill(tr("Request changes ({})"), &[&unsent.to_string()]) } else { tr("Request changes").to_string() };
    let latest = review.latest_version();
    let hint = if !review.awaiting {
        tr("The agent is not waiting for an answer on this plan.").to_string()
    } else if doc.shown != latest {
        fill(tr("You are reading v{}. Approving uses the latest version (v{})."), &[&doc.shown.to_string(), &latest.to_string()])
    } else {
        tr("Request changes sends each commented block, quoted, with your comment.").to_string()
    };
    let note = match error {
        Some(e) => div().child(Label::new(SharedString::from(e.to_string())).text_xs().text_color(c.err)),
        None => div().text_xs().text_color(c.muted).child(hint),
    };
    div()
        .flex_none()
        .px(px(16.0))
        .py(px(10.0))
        .border_t_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(note)
        .child(
            div()
                .flex()
                .justify_end()
                .gap(px(8.0))
                .child(
                    Button::new("plan_request_changes")
                        .outline()
                        .rounded(px(999.0))
                        .label(SharedString::from(changes))
                        .disabled(!review.awaiting)
                        .on_click(cx.listener(|v, _, _, cx| v.on_request_plan_changes(cx))),
                )
                .child(
                    Button::new("plan_approve")
                        .primary()
                        .rounded(px(999.0))
                        .label(tr("Approve"))
                        .disabled(!review.awaiting)
                        .on_click(cx.listener(|v, _, _, cx| v.on_approve_plan(cx))),
                ),
        )
}

fn starts_with_heading(text: Option<&str>) -> bool {
    text.and_then(|t| t.lines().find(|l| !l.trim().is_empty())).is_some_and(|l| l.trim_start().starts_with('#'))
}
