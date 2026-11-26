use crate::protocol::board::{Card, CardStatus};
use gpui_kit::{Image, ImageFormat};
use std::collections::HashSet;
use std::sync::Arc;

#[derive(Debug, Clone)]
pub struct EvidencePreview {
    pub name: String,
    pub is_image: bool,
    pub text: Option<String>,
    pub image: Option<Arc<Image>>,
}

impl EvidencePreview {
    pub fn from_bytes(name: String, bytes: Vec<u8>) -> Self {
        let lower = name.to_lowercase();
        let fmt = if lower.ends_with(".png") {
            Some(ImageFormat::Png)
        } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
            Some(ImageFormat::Jpeg)
        } else if lower.ends_with(".webp") {
            Some(ImageFormat::Webp)
        } else if lower.ends_with(".gif") {
            Some(ImageFormat::Gif)
        } else {
            None
        };

        if let Some(format) = fmt {
            return Self {
                name,
                is_image: true,
                text: None,
                image: Some(Arc::new(Image::from_bytes(format, bytes))),
            };
        }

        Self {
            name,
            is_image: false,
            text: Some(String::from_utf8_lossy(&bytes).into_owned()),
            image: None,
        }
    }
}

/// Board filter pills (Compose: All / With verdict / Blocked).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum BoardFilter {
    #[default]
    All,
    WithVerdict,
    Blocked,
}

impl BoardFilter {
    pub fn keeps(self, card: &Card) -> bool {
        match self {
            Self::All => true,
            Self::WithVerdict => !card.verdicts.is_empty(),
            Self::Blocked => card.status == CardStatus::Blocked,
        }
    }
}

#[derive(Debug, Default)]
pub struct BoardState {
    pub cards: Vec<Card>,
    pub filter: BoardFilter,
    pub selected_card_id: Option<String>,
    pub creating_card: bool,
    pub arena_picker_open: bool,
    pub arena_selected_personas: HashSet<String>,
    pub expanded_gate_history: bool,
    pub collapsed_gate_outputs: HashSet<String>,
    pub evidence_preview: Option<EvidencePreview>,
    pub evidence_error: Option<String>,
}

impl BoardState {
    pub fn upsert_card(&mut self, card: Card) {
        if let Some(existing) = self.cards.iter_mut().find(|c| c.id == card.id) {
            *existing = card;
        } else {
            self.cards.push(card);
        }
    }

    pub fn selected_card(&self) -> Option<&Card> {
        let id = self.selected_card_id.as_deref()?;
        self.cards.iter().find(|c| c.id == id)
    }

    pub fn select_card(&mut self, card_id: Option<String>) {
        if self.selected_card_id != card_id {
            self.selected_card_id = card_id;
            self.arena_picker_open = false;
            self.expanded_gate_history = false;
            self.evidence_preview = None;
            self.evidence_error = None;
        }
    }
}
