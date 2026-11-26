//! The plan as a card in the chat and as a row in the right panel's "Plan" tab.
use super::status::{accent, card_title, status_pill};
use super::PlanHost;
use crate::i18n::{fill, tr};
use crate::protocol::plan::PlanReview;
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, Context, FontWeight, IntoElement, ParentElement, SharedString, Styled};

fn summary(review: &PlanReview) -> String {
    let latest = review.latest_version().to_string();
    let comments = review.comments.len().to_string();
    fill(tr("v{} · {} comments"), &[&latest, &comments])
}

/// Card above the composer (`plan_card_<id>`) with "Review plan" (`plan_open_<id>`).
pub fn render_plan_card<V: PlanHost>(review: &PlanReview, dark: bool, cx: &mut Context<V>) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let id = review.id.clone();
    let tint = accent(review, c);
    div()
        .w_full()
        .max_w(px(860.0))
        .p(px(14.0))
        .rounded(px(16.0))
        .bg(c.surface)
        .border_1()
        .border_color(if review.awaiting { tint } else { c.border })
        .flex()
        .items_center()
        .gap(px(12.0))
        .child(div().size(px(36.0)).rounded(px(10.0)).bg(c.surface2).flex().items_center().justify_center().child(icon("map", 18.0, tint)))
        .child(
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap(px(2.0))
                .child(Label::new(card_title(review)).text_sm().font_weight(FontWeight::SEMIBOLD).text_color(tint))
                .child(div().text_sm().text_color(c.fg).truncate().child(review.title.clone()))
                .child(div().text_xs().text_color(c.muted).child(summary(review))),
        )
        .child(
            Button::new(SharedString::from(format!("plan_open_{}", review.id)))
                .when_primary(review.awaiting)
                .rounded(px(999.0))
                .label(tr("Review plan"))
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_plan(id.clone(), cx))),
        )
}

/// "Plan" tab of the right panel: the session's plan, if it has one.
pub fn render_plan_panel<V: PlanHost>(review: Option<&PlanReview>, dark: bool, cx: &mut Context<V>) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let Some(review) = review else {
        return div()
            .p(px(14.0))
            .child(Label::new(tr("This session has no plan yet. Plans appear here when an agent in plan mode presents one.")).text_xs().text_color(c.muted))
            .into_any_element();
    };
    let id = review.id.clone();
    div()
        .p(px(14.0))
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(div().flex().items_center().justify_between().gap(px(8.0)).child(div().text_sm().font_weight(FontWeight::SEMIBOLD).truncate().child(review.title.clone())).child(status_pill(review, c)))
        .child(div().text_xs().text_color(c.muted).child(summary(review)))
        .children(review.versions.iter().rev().map(|v| {
            let who = if v.author == crate::protocol::plan::PlanAuthor::User { tr("you") } else { tr("agent") };
            div().text_xs().text_color(c.muted).child(format!("v{} · {who}{}", v.version, v.path.as_deref().map(|p| format!(" · {p}")).unwrap_or_default()))
        }))
        .child(
            Button::new(SharedString::from(format!("plan_panel_open_{}", review.id)))
                .primary()
                .rounded(px(999.0))
                .label(tr("Open plan"))
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_plan(id.clone(), cx))),
        )
        .into_any_element()
}

trait WhenPrimary {
    fn when_primary(self, primary: bool) -> Self;
}

impl WhenPrimary for Button {
    fn when_primary(self, primary: bool) -> Self {
        if primary { self.primary() } else { self.outline() }
    }
}
