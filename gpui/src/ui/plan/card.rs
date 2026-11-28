//! The plan as a card in the chat and as a row in the right panel's "Plan" tab.
use super::status::{accent, card_title};
use super::PlanHost;
use crate::i18n::{fill, tr};
use crate::protocol::plan::PlanReview;
use crate::theme::theme_colors;
use crate::ui::kit::{icon_tile, pill_button, PillVariant, READING_WIDTH};
use crate::ui::request_card::RequestCard;
use gpui_kit::{div, px, Context, IntoElement, ParentElement, SharedString, Styled};

fn summary(review: &PlanReview) -> String {
    let latest = review.latest_version().to_string();
    let comments = review.comments.len().to_string();
    fill(tr("v{} · {} comments"), &[&latest, &comments])
}

/// Card above the composer (`plan_card_<id>`) with "Review plan" (`plan_open_<id>`) on the right.
pub fn render_plan_card<V: PlanHost>(review: &PlanReview, dark: bool, cx: &mut Context<V>) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let id = review.id.clone();
    let tint = accent(review, c);
    let variant = if review.awaiting { PillVariant::Primary } else { PillVariant::Outline };
    let open = pill_button(SharedString::from(format!("plan_open_{}", review.id)), tr("Review plan"), variant)
        .on_click(cx.listener(move |v, _, _, cx| v.on_open_plan(id.clone(), cx)));
    div().w_full().max_w(px(READING_WIDTH)).child(
        RequestCard::new(format!("plan_card_{}", review.id), card_title(review), review.awaiting)
            .title_color(tint)
            .leading(icon_tile("map", tint, c))
            .subtitle(div().text_sm().text_color(c.fg).truncate().child(review.title.clone()))
            .subtitle(div().text_xs().text_color(c.muted).child(summary(review)))
            .action(open)
            .render(c),
    )
}
