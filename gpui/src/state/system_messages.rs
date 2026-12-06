//! Lo que el chat necesita saber de los mensajes que no escribiste tú
//! (docs/features/mensajes-del-sistema.md): la etiqueta del aviso, su primera línea y el veredicto.

/// Etiqueta (en inglés, pasa por `tr`) del chip de un aviso de Potion; un `topic` desconocido → «Potion».
pub fn topic_label(topic: &str) -> &'static str {
    match topic {
        "child_turn" => "Agent update",
        "gate" => "Gate",
        "verdict" => "Review verdict",
        "answers" => "Answers",
        "review" => "Review request",
        "arena" => "Arena",
        "debate" => "Debate",
        "routine" => "Routine",
        _ => "Potion",
    }
}

/// (primera línea, resto) del aviso sin el prefijo `[potion] `; el resto puede ir vacío.
pub fn notice_parts(text: &str) -> (&str, &str) {
    let body = text.strip_prefix("[potion] ").unwrap_or(text);
    match body.split_once('\n') {
        Some((first, rest)) => (first, rest.trim()),
        None => (body, ""),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VerdictKind {
    Pass,
    Fail,
    Blocked,
}

impl VerdictKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Pass => "PASS",
            Self::Fail => "FAIL",
            Self::Blocked => "BLOCKED",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Verdict {
    pub kind: VerdictKind,
    pub reason: String,
}

/// Si `text` termina en un objeto JSON con `verdict` PASS|FAIL|BLOCKED (suelto o en un bloque
/// ```` ```json ````, solo espacios detrás), devuelve el texto de antes (sin espacios al final) y el veredicto.
pub fn split_verdict(text: &str) -> Option<(String, Verdict)> {
    let mut body = text.trim_end();
    let fenced = body.ends_with("```");
    if fenced {
        body = body[..body.len() - 3].trim_end();
    }
    if !body.ends_with('}') {
        return None;
    }
    // El objeto de fuera es el sufijo más largo que se lee entero como JSON.
    let (start, value) = body
        .match_indices('{')
        .find_map(|(i, _)| serde_json::from_str::<serde_json::Value>(&body[i..]).ok().map(|v| (i, v)))?;
    let kind = match value.get("verdict")?.as_str()? {
        "PASS" => VerdictKind::Pass,
        "FAIL" => VerdictKind::Fail,
        "BLOCKED" => VerdictKind::Blocked,
        _ => return None,
    };
    let mut before = body[..start].trim_end();
    if fenced {
        before = before.strip_suffix("```json").or_else(|| before.strip_suffix("```"))?;
    }
    let reason = value.get("reason").and_then(|r| r.as_str()).unwrap_or_default().to_string();
    Some((before.trim_end().to_string(), Verdict { kind, reason }))
}
