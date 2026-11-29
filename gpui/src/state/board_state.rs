pub use super::board_helpers::{
    actor_name, evidence_view_kind, file_name_of, parse_tsv, project_name, projects_of,
    reverify_message, reverify_target, reviewers, rule_card_payload, takes_verdict,
    EvidenceViewKind, MAX_EVIDENCE_CHARS,
};
use crate::protocol::board::{Card, CardStatus, VerdictValue};
use gpui_kit::{Image, ImageFormat};
use std::collections::HashSet;
use std::sync::Arc;

#[derive(Debug, Clone)]
pub struct EvidencePreview {
    pub evidence_id: String,
    pub name: String,
    pub kind: EvidenceViewKind,
    pub text: Option<String>,
    pub rows: Option<Vec<Vec<String>>>,
    pub image: Option<Arc<Image>>,
    pub signed_url: Option<String>,
}

impl EvidencePreview {
    pub fn from_bytes(
        evidence_id: String,
        name: String,
        bytes: Vec<u8>,
        signed_url: Option<String>,
    ) -> Self {
        let kind = evidence_view_kind(&name);
        if kind == EvidenceViewKind::Image {
            if let Some(format) = image_format_of(&name) {
                return Self {
                    evidence_id,
                    name,
                    kind,
                    text: None,
                    rows: None,
                    image: Some(Arc::new(Image::from_bytes(format, bytes))),
                    signed_url,
                };
            }
        }
        if matches!(kind, EvidenceViewKind::Video | EvidenceViewKind::External) {
            return Self::external(evidence_id, name, kind, signed_url.unwrap_or_default());
        }
        let raw = String::from_utf8_lossy(&bytes);
        let text: String = raw.chars().take(MAX_EVIDENCE_CHARS).collect();
        if kind == EvidenceViewKind::Table {
            let rows = parse_tsv(&text);
            return Self {
                evidence_id,
                name,
                kind,
                text: None,
                rows: Some(rows),
                image: None,
                signed_url,
            };
        }
        Self {
            evidence_id,
            name,
            kind: EvidenceViewKind::Text,
            text: Some(text),
            rows: None,
            image: None,
            signed_url,
        }
    }

    pub fn external(
        evidence_id: String,
        name: String,
        kind: EvidenceViewKind,
        signed_url: String,
    ) -> Self {
        Self {
            evidence_id,
            name,
            kind,
            text: None,
            rows: None,
            image: None,
            signed_url: (!signed_url.is_empty()).then_some(signed_url),
        }
    }
}

fn image_format_of(name: &str) -> Option<ImageFormat> {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".png") {
        Some(ImageFormat::Png)
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some(ImageFormat::Jpeg)
    } else if lower.ends_with(".webp") {
        Some(ImageFormat::Webp)
    } else if lower.ends_with(".gif") {
        Some(ImageFormat::Gif)
    } else if lower.ends_with(".bmp") {
        Some(ImageFormat::Bmp)
    } else {
        None
    }
}

/// Hub rejected a `card.move`: shown as a dismissible banner on the board.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MoveRejection {
    pub card_title: String,
    pub to: CardStatus,
    pub message: String,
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
    pub project_filter: Option<String>,
    pub selected_card_id: Option<String>,
    pub creating_card: bool,
    pub new_card_project: Option<String>,
    pub move_rejection: Option<MoveRejection>,
    pub blocking_card_id: Option<String>,
    pub review_picker_open: bool,
    pub assign_picker_open: bool,
    pub arena_picker_open: bool,
    pub arena_selected_personas: HashSet<String>,
    pub expanded_gate_history: bool,
    pub collapsed_gate_outputs: HashSet<String>,
    pub open_evidence_id: Option<String>,
    pub evidence_loading: bool,
    pub evidence_preview: Option<EvidencePreview>,
    pub evidence_error: Option<String>,
    pub pending_verdict: Option<VerdictValue>,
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
            self.blocking_card_id = None;
            self.review_picker_open = false;
            self.assign_picker_open = false;
            self.arena_picker_open = false;
            self.expanded_gate_history = false;
            self.collapsed_gate_outputs.clear();
            self.open_evidence_id = None;
            self.evidence_loading = false;
            self.evidence_preview = None;
            self.evidence_error = None;
            self.pending_verdict = None;
        }
    }
}
