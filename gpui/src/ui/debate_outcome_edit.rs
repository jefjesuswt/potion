//! Inline editor state for a proposed debate outcome (`docs/features/debates.md`, state 5).
use crate::i18n::tr;
use crate::protocol::debate::{
    CardsDraft, ChooseDraft, DebateOutcomeDraft, DecisionDraft, DraftCard, RejectedOption,
    RiskItem, RiskSeverity, RisksDraft,
};
use gpui_kit::component::input::{InputState, TextareaState};
use crate::ui::kit::{localized_input, localized_textarea};
use gpui_kit::{App, Entity, Window};

pub struct OutcomeEditorState {
    pub debate_id: String,
    pub error: Option<String>,
    pub kind: OutcomeEditKind,
}

pub enum OutcomeEditKind {
    Choose {
        winner: usize,
        reasons: Entity<TextareaState>,
        rejected: Vec<(Entity<InputState>, Entity<InputState>)>,
    },
    Decision {
        title: Entity<InputState>,
        context: Entity<TextareaState>,
        decision: Entity<TextareaState>,
        consequences: Entity<TextareaState>,
    },
    Cards {
        cards: Vec<(Entity<InputState>, Entity<TextareaState>)>,
    },
    Risks {
        items: Vec<(Entity<InputState>, RiskSeverity, Entity<InputState>)>,
        open_questions: Entity<TextareaState>,
    },
}

pub fn new_edit_input(
    value: &str,
    placeholder: &'static str,
    window: &mut Window,
    cx: &mut App,
) -> Entity<InputState> {
    let val = value.to_string();
    let entity = localized_input(window, cx, placeholder);
    entity.update(cx, |s, cx| s.set_value(val, window, cx));
    entity
}

pub fn new_edit_area(
    value: &str,
    placeholder: &'static str,
    rows: usize,
    window: &mut Window,
    cx: &mut App,
) -> Entity<TextareaState> {
    let val = value.to_string();
    let entity = localized_textarea(window, cx, placeholder, rows);
    entity.update(cx, |s, cx| s.set_value(val, window, cx));
    entity
}

fn split_lines(raw: &str) -> Vec<String> {
    raw.lines().map(str::trim).filter(|l| !l.is_empty()).map(str::to_string).collect()
}

impl OutcomeEditorState {
    pub fn from_draft(
        debate_id: String,
        draft: &DebateOutcomeDraft,
        window: &mut Window,
        cx: &mut App,
    ) -> Self {
        let kind = match draft {
            DebateOutcomeDraft::Choose(d) => OutcomeEditKind::Choose {
                winner: d.winner,
                reasons: new_edit_area(&d.reasons.join("\n"), "One per line", 4, window, cx),
                rejected: d
                    .rejected
                    .iter()
                    .map(|r| {
                        (
                            new_edit_input(&r.option, "Option", window, cx),
                            new_edit_input(&r.why, "Why?", window, cx),
                        )
                    })
                    .collect(),
            },
            DebateOutcomeDraft::Decision(d) => OutcomeEditKind::Decision {
                title: new_edit_input(&d.title, "Title", window, cx),
                context: new_edit_area(&d.context, "Context", 4, window, cx),
                decision: new_edit_area(&d.decision, "Decision", 4, window, cx),
                consequences: new_edit_area(&d.consequences.join("\n"), "One per line", 3, window, cx),
            },
            DebateOutcomeDraft::Cards(d) => OutcomeEditKind::Cards {
                cards: d
                    .cards
                    .iter()
                    .map(|c| {
                        (
                            new_edit_input(&c.title, "Card title…", window, cx),
                            new_edit_area(&c.body, "What has to be done", 3, window, cx),
                        )
                    })
                    .collect(),
            },
            DebateOutcomeDraft::Risks(d) => OutcomeEditKind::Risks {
                items: d
                    .items
                    .iter()
                    .map(|r| {
                        (
                            new_edit_input(&r.risk, "Risk", window, cx),
                            r.severity,
                            new_edit_input(&r.mitigation, "Mitigation", window, cx),
                        )
                    })
                    .collect(),
                open_questions: new_edit_area(
                    &d.open_questions.join("\n"),
                    "One per line",
                    3,
                    window,
                    cx,
                ),
            },
        };
        Self { debate_id, error: None, kind }
    }

    pub fn to_draft(&self, cx: &App) -> DebateOutcomeDraft {
        match &self.kind {
            OutcomeEditKind::Choose { winner, reasons, rejected } => {
                DebateOutcomeDraft::Choose(ChooseDraft {
                    winner: *winner,
                    reasons: split_lines(&reasons.read(cx).value()),
                    rejected: rejected
                        .iter()
                        .map(|(o, w)| RejectedOption {
                            option: o.read(cx).value().trim().to_string(),
                            why: w.read(cx).value().trim().to_string(),
                        })
                        .filter(|r| !r.option.is_empty() || !r.why.is_empty())
                        .collect(),
                })
            }
            OutcomeEditKind::Decision { title, context, decision, consequences } => {
                DebateOutcomeDraft::Decision(DecisionDraft {
                    title: title.read(cx).value().trim().to_string(),
                    context: context.read(cx).value().trim().to_string(),
                    decision: decision.read(cx).value().trim().to_string(),
                    consequences: split_lines(&consequences.read(cx).value()),
                })
            }
            OutcomeEditKind::Cards { cards } => DebateOutcomeDraft::Cards(CardsDraft {
                cards: cards
                    .iter()
                    .map(|(t, b)| DraftCard {
                        title: t.read(cx).value().trim().to_string(),
                        body: b.read(cx).value().trim().to_string(),
                    })
                    .collect(),
            }),
            OutcomeEditKind::Risks { items, open_questions } => {
                DebateOutcomeDraft::Risks(RisksDraft {
                    items: items
                        .iter()
                        .map(|(r, sev, m)| RiskItem {
                            risk: r.read(cx).value().trim().to_string(),
                            severity: *sev,
                            mitigation: m.read(cx).value().trim().to_string(),
                        })
                        .collect(),
                    open_questions: split_lines(&open_questions.read(cx).value()),
                })
            }
        }
    }
}

pub fn severity_label(sev: RiskSeverity) -> &'static str {
    match sev {
        RiskSeverity::Low => tr("Low"),
        RiskSeverity::Medium => tr("Medium"),
        RiskSeverity::High => tr("High"),
    }
}
