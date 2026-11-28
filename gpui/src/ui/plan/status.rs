//! Wording and colours of a plan's status, shared by the chat card, the panel and the document.
use crate::i18n::tr;
use crate::protocol::plan::{PlanReview, PlanStatus};
use crate::theme::PotionColors;
use crate::ui::kit::{pill, PillSize, Tone};
use gpui_kit::{Hsla, IntoElement};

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

fn tone(review: &PlanReview) -> Tone {
    match review.status {
        PlanStatus::Pending => Tone::Warn,
        PlanStatus::ChangesRequested => Tone::Info,
        PlanStatus::Approved => Tone::Ok,
        PlanStatus::Expired => Tone::Neutral,
    }
}

/// Status pill (`plan_status` in the feature map).
pub fn status_pill(review: &PlanReview, c: PotionColors) -> impl IntoElement {
    pill(status_text(review), tone(review), PillSize::Normal, c)
}

/// Colour of the card title; an expired plan reads muted, not as loud as the neutral pill text.
pub fn accent(review: &PlanReview, c: PotionColors) -> Hsla {
    match review.status {
        PlanStatus::Expired => c.muted,
        _ => tone(review).colors(c).0,
    }
}
