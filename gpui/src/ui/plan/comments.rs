//! Comments under the block they talk about, set apart by type (italic, side rule), and the comment box.
use super::PlanHost;
use crate::i18n::{fill, tr};
use crate::protocol::plan::PlanComment;
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::component::Sizable;
use gpui_kit::{div, px, AnyElement, Context, FontWeight, IntoElement, ParentElement, SharedString, Styled};

/// One comment (`plan_comment_<id>`): italic text with a side rule (amber while unsent).
pub fn comment<V: PlanHost>(comment: &PlanComment, show_quote: bool, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let id = comment.id.clone();
    let state = if comment.sent { tr("Sent to the agent") } else { tr("Not sent yet") };
    div()
        .ml(px(12.0))
        .pl(px(12.0))
        .py(px(4.0))
        .border_l_2()
        .border_color(if comment.sent { c.border } else { c.warn })
        .flex()
        .flex_col()
        .gap(px(4.0))
        .children(show_quote.then(|| div().text_xs().text_color(c.muted).line_clamp(2).child(comment.quote.clone())))
        .child(
            div()
                .flex()
                .items_start()
                .gap(px(8.0))
                .child(div().pt(px(2.0)).child(icon("chat", 14.0, if comment.sent { c.muted } else { c.warn })))
                .child(div().flex_1().min_w_0().child(Label::new(SharedString::from(comment.text.clone())).text_sm().italic().text_color(c.fg))),
        )
        .child(
            div()
                .pl(px(22.0))
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(div().text_xs().text_color(c.muted).child(state))
                .children((!comment.sent).then(|| {
                    Button::new(SharedString::from(format!("plan_comment_delete_{}", comment.id)))
                        .ghost()
                        .xsmall()
                        .label(tr("Delete"))
                        .on_click(cx.listener(move |v, _, _, cx| v.on_delete_plan_comment(id.clone(), cx)))
                })),
        )
        .into_any_element()
}

/// The comment box under a block (`plan_comment_send`, `plan_comment_cancel`).
pub fn composer<V: PlanHost>(host: &V, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    div()
        .ml(px(12.0))
        .p(px(8.0))
        .rounded(px(12.0))
        .bg(c.surface)
        .border_1()
        .border_color(c.focus)
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(Input::new(&host.plan_inputs().comment))
        .child(
            div()
                .flex()
                .justify_end()
                .gap(px(6.0))
                .child(Button::new("plan_comment_cancel").ghost().small().label(tr("Cancel")).on_click(cx.listener(|v, _, w, cx| v.on_start_plan_comment(None, w, cx))))
                .child(Button::new("plan_comment_send").primary().small().label(tr("Comment")).on_click(cx.listener(|v, _, w, cx| v.on_send_plan_comment(w, cx)))),
        )
        .into_any_element()
}

/// Comments made on another version, grouped under "From vN", with their quote.
pub fn earlier<V: PlanHost>(comments: &[&crate::protocol::plan::PlanComment], c: PotionColors, cx: &mut Context<V>) -> Vec<AnyElement> {
    let mut out = Vec::new();
    let mut last = None;
    for item in comments {
        if last != Some(item.version) {
            last = Some(item.version);
            let head = fill(tr("From v{}"), &[&item.version.to_string()]);
            out.push(div().pt(px(10.0)).text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(head).into_any_element());
        }
        out.push(comment(item, true, c, cx));
    }
    out
}
