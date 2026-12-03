//! Body of the plan document: blocks with their comments underneath, the diff, or the editor.
use super::blocks::split_blocks;
use super::comments::{comment, composer, earlier};
use super::diff::{diff_lines, diff_stats, DiffKind};
use super::PlanHost;
use crate::i18n::{fill, tr};
use crate::protocol::plan::PlanReview;
use crate::state::plan_state::{PlanDoc, PlanMode, PlanState};
use crate::theme::PotionColors;
use crate::ui::kit::{loading, pill_button, PillVariant};
use crate::ui::markdown::markdown;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::Textarea;
use gpui_kit::component::label::Label;
use gpui_kit::component::Sizable;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

fn loading_plan(c: PotionColors) -> AnyElement {
    div().py(px(24.0)).child(loading(Some(tr("Loading the plan…")), c)).into_any_element()
}

/// Read mode: each block; "Comment" shows on hover only while the block has no comments.
pub fn render_read<V: PlanHost>(host: &V, review: &PlanReview, doc: &PlanDoc, plans: &PlanState, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let Some(text) = plans.text(&review.id, doc.shown) else { return loading_plan(c) };
    let rows = split_blocks(text).into_iter().enumerate().map(|(i, block)| {
        let threads: Vec<_> = review.comments.iter().filter(|m| m.version == doc.shown && m.block == i).collect();
        let commenting = doc.commenting == Some(i);
        let group = SharedString::from(format!("plan_block_{i}"));
        let hover_btn = (threads.is_empty() && !commenting).then(|| {
            // Floats over the block's top-right corner, so it takes no width from the text.
            div().absolute().top(px(2.0)).right(px(2.0)).rounded(px(8.0)).bg(c.surface).shadow_sm().invisible().group_hover(group.clone(), |s| s.visible()).child(
                Button::new(SharedString::from(format!("plan_comment_btn_{i}")))
                    .ghost()
                    .xsmall()
                    .label(tr("Comment"))
                    .on_click(cx.listener(move |v, _, w, cx| v.on_start_plan_comment(Some(i), w, cx))),
            )
        });
        let add_btn = (!threads.is_empty() && !commenting).then(|| {
            div().ml(px(26.0)).flex().child(
                Button::new(SharedString::from(format!("plan_comment_add_{i}")))
                    .ghost()
                    .xsmall()
                    .label(tr("Add comment"))
                    .on_click(cx.listener(move |v, _, w, cx| v.on_start_plan_comment(Some(i), w, cx))),
            )
        });
        div()
            .group(group.clone())
            .flex()
            .flex_col()
            .gap(px(6.0))
            .child(
                div()
                    .relative()
                    .px(px(8.0))
                    .py(px(2.0))
                    .rounded(px(8.0))
                    .when(commenting, |d| d.bg(c.surface2))
                    .hover(move |d| d.bg(c.surface2))
                    .child(div().min_w_0().child(markdown(format!("plan_md_{}_{}_{i}", review.id, doc.shown), block)))
                    .children(hover_btn),
            )
            .children(threads.iter().map(|m| comment(m, false, c, cx)))
            .children(add_btn)
            .children(commenting.then(|| composer(host, c, cx)))
            .into_any_element()
    });
    let others: Vec<_> = review.comments.iter().filter(|m| m.version != doc.shown).collect();
    div().flex().flex_col().gap(px(6.0)).children(rows).children(earlier(&others, c, cx)).into_any_element()
}

/// Compare mode (`plan_diff`): what changed since the previous version, then that version's comments.
pub fn render_compare<V: PlanHost>(review: &PlanReview, doc: &PlanDoc, plans: &PlanState, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let Some(prev) = plans.previous_version() else { return loading_plan(c) };
    let (Some(old), Some(new)) = (plans.text(&review.id, prev), plans.text(&review.id, doc.shown)) else { return loading_plan(c) };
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
            .gap(px(6.0))
            .px(px(8.0))
            .py(px(1.0))
            .when_some(bg, |d, bg| d.bg(bg))
            .font_family(crate::theme::FONT_MONO)
            .child(div().w(px(8.0)).text_color(fg).child(sign))
            .child(div().flex_1().min_w_0().text_color(if l.kind == DiffKind::Same { c.fg } else { fg }).child(if l.text.is_empty() { " ".to_string() } else { l.text }))
    });
    let prev_comments: Vec<_> = review.comments.iter().filter(|m| m.version == prev).collect();
    let summary = diff_summary(prev, doc.shown, added, removed);
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(Label::new(SharedString::from(summary)).font_weight(FontWeight::MEDIUM))
        .child(div().id("plan_diff").rounded(px(10.0)).border_1().border_color(c.border).bg(c.surface).py(px(6.0)).flex().flex_col().children(rows))
        .children(earlier(&prev_comments, c, cx))
        .into_any_element()
}

/// Edit mode (`plan_editor`): the raw markdown; saving makes a new version written by you.
pub fn render_editor<V: PlanHost>(host: &V, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(div().text_color(c.muted).child(tr("Your edit becomes a new version. If you approve it, the agent follows your text.")))
        .child(Textarea::new(&host.plan_inputs().editor).h(px(420.0)).font_family(crate::theme::FONT_MONO))
        .child(
            div()
                .flex()
                .justify_end()
                .gap(px(8.0))
                .child(pill_button("plan_edit_cancel", tr("Cancel"), PillVariant::Ghost).on_click(cx.listener(|v, _, w, cx| v.on_set_plan_mode(PlanMode::Read, w, cx))))
                .child(pill_button("plan_edit_save", tr("Save as new version"), PillVariant::Primary).on_click(cx.listener(|v, _, w, cx| v.on_save_plan_edit(w, cx)))),
        )
        .into_any_element()
}

/// «v1 → v2: 1 line added, 3 removed», con singular y plural en cada idioma (#53).
pub(crate) fn diff_summary(prev: u32, shown: u32, added: usize, removed: usize) -> String {
    let added = if added == 1 { tr("1 line added").to_string() } else { fill(tr("{} lines added"), &[&added.to_string()]) };
    let removed = if removed == 1 { tr("1 removed").to_string() } else { fill(tr("{} removed"), &[&removed.to_string()]) };
    format!("v{prev} → v{shown}: {added}, {removed}")
}
