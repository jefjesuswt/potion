//! Agrupación pura de llamadas a herramientas seguidas del mismo tipo
//! (`docs/features/herramientas-en-el-chat.md`). Espejo de `ToolGroups.kt`.
use super::transcript::TranscriptItem;

/// Un grupo de llamadas seguidas a herramientas del mismo tipo. `[name]`: el tipo común
/// ("Bash"); `[tools]`: las llamadas en orden.
#[derive(Debug, Clone, PartialEq)]
pub struct ToolGroup {
    pub name: String,
    pub tools: Vec<TranscriptItem>,
}

impl ToolGroup {
    pub fn key(&self) -> String {
        match self.tools.first() {
            Some(TranscriptItem::Tool { tool_use_id, .. }) => format!("g:{tool_use_id}"),
            _ => "g:empty".to_string(),
        }
    }

    pub fn tool_ids(&self) -> Vec<&str> {
        self.tools
            .iter()
            .filter_map(|t| match t {
                TranscriptItem::Tool { tool_use_id, .. } => Some(tool_use_id.as_str()),
                _ => None,
            })
            .collect()
    }

    pub fn running(&self) -> bool {
        self.tools.iter().any(|t| matches!(t, TranscriptItem::Tool { result: None, .. }))
    }

    pub fn has_error(&self) -> bool {
        self.tools.iter().any(|t| matches!(t, TranscriptItem::Tool { is_error: true, .. }))
    }
}

/// El feed ya plegado: una fila suelta o un grupo de herramientas.
#[derive(Debug, Clone, PartialEq)]
pub enum GroupedItem {
    Single(TranscriptItem),
    Group(ToolGroup),
}

/// Clave de agrupación: el tipo de herramienta (`name`). La tarjeta 3 pasará aquí su
/// propia clave para apartar las herramientas de Potion sin tocar esto.
pub fn tool_group_key(item: &TranscriptItem) -> String {
    match item {
        TranscriptItem::Tool { name, .. } => name.clone(),
        _ => String::new(),
    }
}

/// El tipo de herramienta para su icono (`docs/features/herramientas-en-el-chat.md`, tabla tipo → icono).
/// Espejo de `ToolKind` en `ToolGroups.kt`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToolKind {
    Bash,
    Edit,
    Read,
    Search,
    Mcp,
    Agent,
    Other,
}

/// Clasifica por `name`; los `mcp__*` van juntos para que la tarjeta de Potion los aparte sin tocar esto.
pub fn kind_of(name: &str) -> ToolKind {
    if name == "Bash" {
        ToolKind::Bash
    } else if ["Edit", "Write", "MultiEdit", "NotebookEdit"].contains(&name) {
        ToolKind::Edit
    } else if name == "Read" {
        ToolKind::Read
    } else if ["Grep", "Glob"].contains(&name) {
        ToolKind::Search
    } else if name.starts_with("mcp__") {
        ToolKind::Mcp
    } else if name == "Task" {
        ToolKind::Agent
    } else {
        ToolKind::Other
    }
}

/// Resumen legible para la fila plegada: si es un objeto JSON (los MCP), enseña hasta 2 pares
/// `clave: valor`; si no, el resumen tal cual. Espejo de `readableSummary` en `ToolGroups.kt`.
pub fn readable_summary(summary: &str) -> String {
    const MAX_LEN: usize = 60;
    fn cut(s: &str, max: usize) -> String {
        if s.chars().count() <= max {
            s.to_string()
        } else {
            format!("{}…", s.chars().take(max - 1).collect::<String>())
        }
    }
    let t = summary.trim();
    if !t.starts_with('{') {
        return summary.to_string();
    }
    let v: serde_json::Value = match serde_json::from_str(t) {
        Ok(v) => v,
        Err(_) => return "…".to_string(),
    };
    let obj = match v.as_object() {
        Some(o) if !o.is_empty() => o,
        _ => return "…".to_string(),
    };
    let mut pairs = Vec::new();
    for (k, v) in obj.iter().take(2) {
        let val = match v {
            serde_json::Value::String(s) => s.clone(),
            serde_json::Value::Null => continue,
            other => cut(&other.to_string(), 24),
        };
        pairs.push(format!("{k}: {val}"));
    }
    if pairs.is_empty() {
        return "…".to_string();
    }
    cut(&pairs.join(", "), MAX_LEN)
}

/// Junta las `Tool` seguidas con la misma `group_key` en un `GroupedItem::Group`.
/// Cualquier otro item (texto del agente, mensaje, fin de turno, fallo) corta el grupo, y una
/// herramienta suelta queda como `Single`.
pub fn group_tools(items: &[TranscriptItem], group_key: impl Fn(&TranscriptItem) -> String) -> Vec<GroupedItem> {
    let mut out: Vec<GroupedItem> = Vec::with_capacity(items.len());
    let mut pending: Vec<TranscriptItem> = Vec::new();
    let mut pending_key: Option<String> = None;
    let flush = |pending: &mut Vec<TranscriptItem>, pending_key: &mut Option<String>, out: &mut Vec<GroupedItem>| {
        if pending.is_empty() {
            return;
        }
        if pending.len() == 1 {
            out.push(GroupedItem::Single(pending.remove(0)));
        } else {
            let name = match &pending[0] {
                TranscriptItem::Tool { name, .. } => name.clone(),
                _ => String::new(),
            };
            out.push(GroupedItem::Group(ToolGroup { name, tools: std::mem::take(pending) }));
        }
        *pending_key = None;
    };
    for item in items {
        if matches!(item, TranscriptItem::Tool { .. }) {
            let key = group_key(item);
            if !pending.is_empty() && pending_key.as_ref() != Some(&key) {
                flush(&mut pending, &mut pending_key, &mut out);
            }
            if pending.is_empty() {
                pending_key = Some(key);
            }
            pending.push(item.clone());
        } else {
            flush(&mut pending, &mut pending_key, &mut out);
            out.push(GroupedItem::Single(item.clone()));
        }
    }
    flush(&mut pending, &mut pending_key, &mut out);
    out
}
