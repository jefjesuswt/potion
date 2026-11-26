//! Body of the plan document: blocks with their margin threads, the diff, or the editor.
use super::blocks::split_blocks;
use super::diff::{diff_lines, diff_stats, DiffKind};
use super::margin::{composer, earlier, margin_column, thread};
use super::PlanHost;
use crate::i18n::{fill, tr};
use crate::protocol::plan::PlanReview;
use crate::state::plan_state::{PlanDoc, PlanMode, PlanState};
use crate::theme::PotionColors;
use crate::ui::markdown::markdown;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::Sizable;
use gpui_kit::component::input::Textarea;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

const READ_W: f32 = 720.0;
/// Column of the per-block "Comment" button, between the text and the margin.
const ACTION_W: f32 = 84.0;

fn loading(c: PotionColors) -> AnyElement {
    div().py(px(32.0)).text_sm().text_color(c.muted).child(tr("Loading the plan…")).into_any_element()
}

/// Read mode: each block, its comment button, and its threads in the margin at the same height.
pub fn render_read<V: PlanHost>(host: &V, review: &PlanReview, doc: &PlanDoc, plans: &PlanState, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let Some(text) = plans.text(&review.id, doc.shown) else { return loading(c) };
    let rows = split_blocks(text).into_iter().enumerate().map(|(i, block)| {
        let threads: Vec<_> = review.comments.iter().filter(|m| m.version == doc.shown && m.block == i).collect();
        let mut side: Vec<AnyElement> = threads.iter().map(|m| thread(m, false, c, cx)).collect();
        if doc.commenting == Some(i) {
            side.push(composer(host, c, cx));
        }
        let commented = !threads.is_empty();
        div()
            .flex()
            .items_start()
            .gap(px(16.0))
            .child(
                div()
                    .w(px(READ_W))
                    .min_w_0()
                    .pl(px(12.0))
                    .border_l_2()
                    .border_color(if commented { c.warn } else { gpui_kit::transparent_black() })
                    .when(doc.commenting == Some(i), |d| d.bg(c.surface2).rounded(px(8.0)))
                    .text_size(px(15.0))
                    .child(markdown(format!("plan_md_{}_{}_{i}", review.id, doc.shown), block)),
            )
            .child(
                div().w(px(ACTION_W)).flex_none().child(
                    Button::new(SharedString::from(format!("plan_comment_btn_{i}")))
                        .ghost()
                        .small()
                        .label(tr("Comment"))
                        .on_click(cx.listener(move |v, _, w, cx| v.on_start_plan_comment(Some(i), w, cx))),
                ),
            )
            .child(margin_column(side))
            .into_any_element()
    });
    let others: Vec<_> = review.comments.iter().filter(|m| m.version != doc.shown).collect();
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .children(rows)
        .when(!others.is_empty(), |d| {
            d.child(div().flex().gap(px(16.0)).child(div().w(px(READ_W))).child(div().w(px(ACTION_W))).child(margin_column(earlier(&others, c, cx))))
        })
        .into_any_element()
}

/// Compare mode (`plan_diff`): what changed since the previous version, next to that version's comments.
pub fn render_compare<V: PlanHost>(review: &PlanReview, doc: &PlanDoc, plans: &PlanState, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let Some(prev) = plans.previous_version() else { return loading(c) };
    let (Some(old), Some(new)) = (plans.text(&review.id, prev), plans.text(&review.id, doc.shown)) else { return loading(c) };
    let lines = diff_lines(old, new);
    let (added, removed) = diff_stats(&lines);
    let rows = lines.into_iter().map(|l| {
        let (sign, fg, bg) = match l.kind {
            DiffKind::Added => ("+", c.ok, Some(c.ok_bg)),
            DiffKind::Removed => ("-", c.err, Some(c.err_bg)),
            DiffKind::Same => (" ", c.muted, None),
        };
        div()
            .flex()
            .gap(px(8.0))
            .px(px(8.0))
            .py(px(1.0))
            .when_some(bg, |d, bg| d.bg(bg))
            .font_family(crate::theme::FONT_MONO)
            .text_sm()
            .child(div().w(px(10.0)).text_color(fg).child(sign))
            .child(div().flex_1().min_w_0().text_color(if l.kind == DiffKind::Same { c.fg } else { fg }).child(if l.text.is_empty() { " ".to_string() } else { l.text }))
    });
    let prev_comments: Vec<_> = review.comments.iter().filter(|m| m.version == prev).collect();
    let summary = fill(tr("v{} → v{}: {} lines added, {} removed"), &[&prev.to_string(), &doc.shown.to_string(), &added.to_string(), &removed.to_string()]);
    div()
        .flex()
        .items_start()
        .gap(px(16.0))
        .child(
            div()
                .w(px(READ_W + ACTION_W + 16.0))
                .flex()
                .flex_col()
                .gap(px(8.0))
                .child(Label::new(SharedString::from(summary)).text_sm().font_weight(FontWeight::SEMIBOLD))
                .child(div().id("plan_diff").rounded(px(10.0)).border_1().border_color(c.border).bg(c.surface).py(px(6.0)).flex().flex_col().children(rows)),
        )
        .child(margin_column(earlier(&prev_comments, c, cx)))
        .into_any_element()
}

/// Edit mode (`plan_editor`): the raw markdown; saving makes a new version written by you.
pub fn render_editor<V: PlanHost>(host: &V, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    div()
        .w(px(READ_W + ACTION_W + 16.0))
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(div().text_xs().text_color(c.muted).child(tr("Your edit becomes a new version. If you approve it, the agent follows your text.")))
        .child(Textarea::new(&host.plan_inputs().editor).h(px(480.0)).font_family(crate::theme::FONT_MONO))
        .child(
            div()
                .flex()
                .justify_end()
                .gap(px(8.0))
                .child(Button::new("plan_edit_cancel").ghost().rounded(px(999.0)).label(tr("Cancel")).on_click(cx.listener(|v, _, w, cx| v.on_set_plan_mode(PlanMode::Read, w, cx))))
                .child(Button::new("plan_edit_save").primary().rounded(px(999.0)).label(tr("Save as new version")).on_click(cx.listener(|v, _, w, cx| v.on_save_plan_edit(w, cx)))),
        )
        .into_any_element()
}
