//! Comment threads in the document's side margin, next to the block they talk about.
use super::PlanHost;
use crate::i18n::{fill, tr};
use crate::protocol::plan::PlanComment;
use crate::theme::PotionColors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::Sizable;
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, AnyElement, Context, Div, FontWeight, IntoElement, ParentElement, SharedString, Styled};

pub const MARGIN_W: f32 = 300.0;

/// The margin column; `children` are threads and the comment box.
pub fn margin_column(children: Vec<AnyElement>) -> Div {
    div().w(px(MARGIN_W)).flex_none().flex().flex_col().gap(px(8.0)).children(children)
}

/// One comment (`plan_comment_<id>`): its text, whether it was sent, and delete while unsent.
pub fn thread<V: PlanHost>(comment: &PlanComment, show_quote: bool, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let id = comment.id.clone();
    let state = if comment.sent { tr("Sent to the agent") } else { tr("Not sent yet") };
    div()
        .p(px(10.0))
        .rounded(px(12.0))
        .bg(c.surface)
        .border_1()
        .border_color(if comment.sent { c.border } else { c.warn })
        .flex()
        .flex_col()
        .gap(px(6.0))
        .children(show_quote.then(|| {
            div().pl(px(8.0)).border_l_2().border_color(c.border).text_xs().text_color(c.muted).line_clamp(3).child(comment.quote.clone())
        }))
        .child(Label::new(SharedString::from(comment.text.clone())).text_sm())
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(div().text_xs().text_color(c.muted).child(state))
                .children((!comment.sent).then(|| {
                    Button::new(SharedString::from(format!("plan_comment_delete_{}", comment.id)))
                        .ghost()
                        .small()
                        .label(tr("Delete"))
                        .on_click(cx.listener(move |v, _, _, cx| v.on_delete_plan_comment(id.clone(), cx)))
                })),
        )
        .into_any_element()
}

/// The comment box under a block's threads (`plan_comment_input`, `plan_comment_send`).
pub fn composer<V: PlanHost>(host: &V, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    div()
        .p(px(10.0))
        .rounded(px(12.0))
        .bg(c.surface)
        .border_1()
        .border_color(c.focus)
        .flex()
        .flex_col()
        .gap(px(8.0))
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

/// Comments made on another version, grouped under "From vN".
pub fn earlier<V: PlanHost>(comments: &[&PlanComment], c: PotionColors, cx: &mut Context<V>) -> Vec<AnyElement> {
    let mut out = Vec::new();
    let mut last = None;
    for comment in comments {
        if last != Some(comment.version) {
            last = Some(comment.version);
            let head = fill(tr("From v{}"), &[&comment.version.to_string()]);
            out.push(div().pt(px(6.0)).text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(head).into_any_element());
        }
        out.push(thread(comment, true, c, cx));
    }
    out
}
