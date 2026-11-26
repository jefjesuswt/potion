//! Wording and colours of a plan's status, shared by the chat card, the panel and the document.
use crate::i18n::tr;
use crate::protocol::plan::{PlanReview, PlanStatus};
use crate::theme::PotionColors;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, FontWeight, Hsla, IntoElement, ParentElement, Styled};

pub fn status_text(review: &PlanReview) -> &'static str {
    match review.status {
        PlanStatus::Pending if review.awaiting => tr("Waiting for your review"),
        PlanStatus::Pending => tr("Not waiting"),
        PlanStatus::ChangesRequested => tr("Agent is revising…"),
        PlanStatus::Approved => tr("Approved"),
        PlanStatus::Expired => tr("Expired"),
    }
}

/// Headline for the card in the chat.
pub fn card_title(review: &PlanReview) -> &'static str {
    match review.status {
        PlanStatus::Pending => tr("Plan ready for review"),
        PlanStatus::ChangesRequested => tr("Changes requested"),
        PlanStatus::Approved => tr("Plan approved"),
        PlanStatus::Expired => tr("Plan review expired"),
    }
}

fn tone(review: &PlanReview, c: PotionColors) -> (Hsla, Hsla) {
    match review.status {
        PlanStatus::Pending => (c.warn, c.warn_bg),
        PlanStatus::ChangesRequested => (c.info, c.info_bg),
        PlanStatus::Approved => (c.ok, c.ok_bg),
        PlanStatus::Expired => (c.muted, c.surface2),
    }
}

/// Status pill (`plan_status` in the feature map).
pub fn status_pill(review: &PlanReview, c: PotionColors) -> impl IntoElement {
    let (fg, bg) = tone(review, c);
    div()
        .px(px(10.0))
        .py(px(3.0))
        .rounded_full()
        .bg(bg)
        .child(Label::new(status_text(review)).text_xs().font_weight(FontWeight::SEMIBOLD).text_color(fg))
}

pub fn accent(review: &PlanReview, c: PotionColors) -> Hsla {
    tone(review, c).0
}
