use crate::protocol::models::{EffortLevel, PermissionMode, SessionSettings};
use crate::protocol::persona::{ModelOption, AGY, CLAUDE, OPENCODE};
use std::collections::BTreeMap;

pub const CONTEXT_WINDOW_TOKENS: u64 = 200_000;

#[derive(Debug, Clone)]
pub enum ModelMenuRow {
    EffortEntry,
    Divider,
    Title(String),
    Option(ModelOption),
}

pub fn build_model_rows(
    settings: &SessionSettings,
    models: &[ModelOption],
    runtime: &str,
) -> (Vec<ModelMenuRow>, Option<usize>, Vec<EffortLevel>) {
    let own: Vec<ModelOption> = models.iter().filter(|m| m.runtime == runtime).cloned().collect();
    let current = own.iter().find(|m| m.value == settings.model);
    let efforts = current
        .map(|m| m.efforts.clone())
        .unwrap_or_else(|| if runtime == AGY { vec![] } else { all_efforts() });

    let all = if own.is_empty() {
        vec![ModelOption {
            value: settings.model.clone(),
            display_name: model_label(&settings.model, models),
            efforts: efforts.clone(),
            runtime: runtime.to_string(),
        }]
    } else {
        own
    };

    let mut rows = Vec::new();
    if runtime != CLAUDE {
        if !efforts.is_empty() || runtime == OPENCODE {
            rows.push(ModelMenuRow::EffortEntry);
        }
        let mut groups: BTreeMap<String, Vec<ModelOption>> = BTreeMap::new();
        for m in all {
            groups.entry(model_group_key(&m.value, runtime)).or_default().push(m);
        }
        for (group, list) in groups {
            rows.push(ModelMenuRow::Divider);
            rows.push(ModelMenuRow::Title(provider_label(&group).to_string()));
            for m in list {
                rows.push(ModelMenuRow::Option(m));
            }
        }
    } else {
        rows.push(ModelMenuRow::Title("Model".to_string()));
        for m in all {
            rows.push(ModelMenuRow::Option(m));
        }
        rows.push(ModelMenuRow::Divider);
        rows.push(ModelMenuRow::EffortEntry);
    }

    let selected_idx = rows
        .iter()
        .position(|r| matches!(r, ModelMenuRow::Option(m) if m.value == settings.model));
    (rows, selected_idx, efforts)
}

fn all_efforts() -> Vec<EffortLevel> {
    vec![
        EffortLevel::None,
        EffortLevel::Minimal,
        EffortLevel::Low,
        EffortLevel::Medium,
        EffortLevel::High,
        EffortLevel::XHigh,
        EffortLevel::Max,
    ]
}

pub fn runtime_modes(runtime: &str) -> &'static [(PermissionMode, &'static str, &'static str)] {
    match runtime {
        OPENCODE => &[
            (PermissionMode::Default, "Build", "Build agent: edits files and runs commands"),
            (PermissionMode::Plan, "Plan", "Plan agent: reads and proposes, changes nothing"),
            (PermissionMode::Auto, "Auto", "Build agent, approving everything"),
        ],
        AGY => &[
            (PermissionMode::Auto, "Auto", "Runs with --mode auto"),
            (PermissionMode::Default, "Manual", "Default agy review policy"),
            (PermissionMode::AcceptEdits, "Accept edits", "Runs with --mode accept-edits"),
            (PermissionMode::Plan, "Plan", "Plans before editing (--mode plan)"),
        ],
        _ => &[
            (PermissionMode::Auto, "Auto", "Decides by itself and asks before anything risky"),
            (PermissionMode::Default, "Manual", "Asks before every action"),
            (PermissionMode::AcceptEdits, "Accept edits", "Edits files without asking"),
            (PermissionMode::Plan, "Plan", "Proposes a plan before touching anything"),
        ],
    }
}

fn model_group_key(value: &str, runtime: &str) -> String {
    if runtime == AGY {
        let lower = value.to_lowercase();
        if lower.starts_with("gemini") {
            "gemini".into()
        } else if lower.starts_with("claude") {
            "claude-agy".into()
        } else {
            "other".into()
        }
    } else if let Some((prefix, _)) = value.split_once('/') {
        prefix.to_string()
    } else {
        runtime.to_string()
    }
}

pub fn provider_label(provider: &str) -> &str {
    match provider {
        "opencode" => "OpenCode Zen",
        "opencode-go" => "OpenCode Go",
        "gemini" => "Gemini",
        "claude-agy" => "Claude via agy",
        "other" => "Other",
        other => other,
    }
}

pub fn model_label(model: &str, models: &[ModelOption]) -> String {
    if let Some(m) = models.iter().find(|m| m.value == model) {
        return m.display_name.clone();
    }
    match model.to_lowercase().as_str() {
        "opus" => "Opus 5.5".into(),
        "sonnet" => "Sonnet 5.5".into(),
        "haiku" => "Haiku 5.5".into(),
        "fable" => "Fable 5.2".into(),
        _ => model.split('/').next_back().unwrap_or(model).to_string(),
    }
}

pub fn effort_label(e: Option<EffortLevel>) -> &'static str {
    match e {
        None => "Default",
        Some(EffortLevel::None) => "Off",
        Some(EffortLevel::Minimal) => "Minimal",
        Some(EffortLevel::Low) => "Low",
        Some(EffortLevel::Medium) => "Medium",
        Some(EffortLevel::High) => "High",
        Some(EffortLevel::XHigh) => "Extra high",
        Some(EffortLevel::Max) => "Max",
    }
}

pub fn mode_label(m: PermissionMode) -> &'static str {
    match m {
        PermissionMode::Auto => "Auto",
        PermissionMode::Plan => "Plan",
        PermissionMode::Default => "Manual",
        PermissionMode::AcceptEdits => "Accept edits",
        PermissionMode::DontAsk => "Don't ask",
    }
}
