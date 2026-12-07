//! Pure helpers for the Board and Evidence viewer (Compose `BoardModel.kt` + `HarnessCards.kt`).
use crate::protocol::board::{Actor, Card, CardStatus, VerdictValue};
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;

/// Max characters shown inline for text/log evidence (matches Compose `EvidenceContent.kt`).
pub const MAX_EVIDENCE_CHARS: usize = 200_000;

/// How an evidence file is displayed in the viewer (Compose `BoardModel.kt::EvidenceView`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EvidenceViewKind {
    Image,
    Table,
    Text,
    Video,
    External,
}

pub fn evidence_view_kind(file_name: &str) -> EvidenceViewKind {
    let ext = file_name
        .rsplit('.')
        .next()
        .filter(|_| file_name.contains('.'))
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" => EvidenceViewKind::Image,
        "tsv" => EvidenceViewKind::Table,
        "txt" | "log" | "md" | "csv" | "json" | "xml" | "yaml" | "yml" | "diff" | "patch" => {
            EvidenceViewKind::Text
        }
        "mp4" | "webm" | "mov" | "mkv" => EvidenceViewKind::Video,
        _ => EvidenceViewKind::External,
    }
}

/// Parses `.tsv` text into rectangular rows (Compose `BoardModel.kt::parseTsv`).
pub fn parse_tsv(text: &str) -> Vec<Vec<String>> {
    let rows: Vec<Vec<String>> = text
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| line.split('\t').map(String::from).collect())
        .collect();
    let width = rows.iter().map(Vec::len).max().unwrap_or(0);
    rows.into_iter()
        .map(|mut row| {
            row.resize(width, String::new());
            row
        })
        .collect()
}

/// Distinct sorted project directories across all cards (Compose `BoardModel.kt::projectsOf`).
pub fn projects_of(cards: &[Card]) -> Vec<String> {
    let mut out: Vec<String> = cards.iter().map(|c| c.project_dir.clone()).collect();
    out.sort();
    out.dedup();
    out
}

pub fn project_name(dir: &str) -> &str {
    dir.trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .filter(|s| !s.is_empty())
        .unwrap_or(dir)
}

pub fn file_name_of(path: &str) -> &str {
    path.rsplit(['/', '\\'])
        .next()
        .filter(|s| !s.is_empty())
        .unwrap_or(path)
}

pub fn actor_name<'a>(actor: &'a Actor, personas: &'a [PersonaSummary]) -> &'a str {
    match actor {
        Actor::Human => "You",
        Actor::Session { persona_id, .. } => personas
            .iter()
            .find(|p| p.id == *persona_id)
            .map(|p| p.name.as_str())
            .unwrap_or(persona_id.as_str()),
    }
}

/// Eligible reviewers: `revisor`/`verificador`, falling back to any non-coordinator (Compose `reviewers`).
pub fn reviewers(personas: &[PersonaSummary]) -> Vec<&PersonaSummary> {
    let spec: Vec<_> = personas
        .iter()
        .filter(|p| p.role == "revisor" || p.role == "verificador")
        .collect();
    if !spec.is_empty() {
        return spec;
    }
    personas.iter().filter(|p| p.role != "coordinador").collect()
}

/// Session that submitted the latest non-PASS verdict (Compose `reverifyTarget`).
pub fn reverify_target(card: &Card) -> Option<(&str, &str)> {
    let last = card.verdicts.last()?;
    if last.verdict == VerdictValue::PASS {
        return None;
    }
    match &last.by {
        Actor::Session { session_id, persona_id } => Some((session_id.as_str(), persona_id.as_str())),
        Actor::Human => None,
    }
}

pub fn reverify_message(card: &Card) -> String {
    let ev = if card.evidence.is_empty() {
        "none yet".to_string()
    } else {
        card.evidence
            .iter()
            .map(|e| format!("{} {}", e.id, e.path))
            .collect::<Vec<_>>()
            .join(", ")
    };
    format!(
        "Please verify card {} («{}») again. Its evidence: {ev}. Submit your verdict with verdict_submit.",
        card.id, card.title
    )
}

pub fn takes_verdict(status: CardStatus) -> bool {
    !matches!(status, CardStatus::Backlog | CardStatus::Ready | CardStatus::Done)
}

/// Worker al que escribir desde el detalle (feature steer-desde-la-tarjeta, estados 1-4):
/// solo en curso, con owner y sesión viva. Nada más: sin owner, con la sesión parada o fuera
/// de curso no hay campo (Compose `steerTarget`).
pub fn steer_target<'a>(card: &Card, sessions: &'a [SessionSummary]) -> Option<&'a SessionSummary> {
    if card.status != CardStatus::InProgress {
        return None;
    }
    let owner = card.owner_session_id.as_deref()?;
    sessions.iter().find(|s| s.id == owner && s.state.is_live())
}

/// Si el ack de un steer debe vaciar el campo: sigues en esa tarjeta y no escribiste nada más
/// desde el envío. Los bordes blancos no cuentan: se comparan recortados. Si cambiaste de
/// tarjeta o seguiste escribiendo, el texto se queda.
pub fn should_clear_steer(selected: Option<&str>, sent_card: &str, current: &str, sent: &str) -> bool {
    selected == Some(sent_card) && current.trim() == sent.trim()
}

/// Review → Done directo (hub `canDirectDone`): último veredicto PASS de una
/// sesión distinta del owner, con al menos una evidencia. El clic humano es la
/// verificación: no exige captura del feature map ni huella de gates al día.
pub fn can_direct_done(card: &Card) -> bool {
    if card.status != CardStatus::Review {
        return false;
    }
    let Some(last) = card.verdicts.last() else {
        return false;
    };
    if last.verdict != VerdictValue::PASS {
        return false;
    }
    if last.evidence_ids.is_empty() {
        return false;
    }
    if let Actor::Session { session_id, .. } = &last.by {
        if Some(session_id.as_str()) == card.owner_session_id.as_deref() {
            return false;
        }
    }
    true
}

/// Builds a layer-3 rule card from a mistake (Compose `HarnessCards.kt::ruleCard`).
pub fn rule_card_payload(source: &Card, mistake: &str) -> (String, String) {
    let first: String = mistake.lines().next().unwrap_or("").chars().take(60).collect();
    let short_id: String = source.id.chars().take(8).collect();
    let quoted = mistake.trim().replace('\n', "\n> ");
    let title = format!("Rule: {first}");
    let body = format!(
        "Turn this mistake into a layer-3 check so it can't happen again. It came up on card {short_id} «{}»:\n\n> {quoted}\n\n- Add the cheapest check that fails the build when this happens: an architecture test, an invariant script, a lint rule or a type.\n- Wire it into `.potion/harness.json` (try it with `harness_run`) so the gates run it.\n- Show it failing on the bad case and passing on the current code. Its error message must say how to fix it.",
        source.title
    );
    (title, body)
}
