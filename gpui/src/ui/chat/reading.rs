//! The centered reading column shared by transcript, permission and question cards.
use crate::ui::kit::{page_column, READING_WIDTH};
use gpui_kit::{px, Styled};

pub fn column() -> gpui_kit::Div {
    page_column(READING_WIDTH).gap(px(12.0))
}
