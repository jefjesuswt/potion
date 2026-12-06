//! Environments of the selector (docs/features/selector-environment.md): which project each session
//! and card belongs to, the options of the selector and what a choice keeps. Pure, no UI.
use crate::protocol::board::Card;
use crate::protocol::models::SessionSummary;
use crate::state::board_helpers::project_name;
use std::collections::HashMap;

/// What the selector shows: everything, one environment (its folder) or the chats without a folder.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum EnvChoice {
    #[default]
    All,
    NoEnv,
    Env(String),
}

impl EnvChoice {
    /// Whether something in environment `env` (`None` = no folder) passes this choice.
    pub fn keeps(&self, env: Option<&str>) -> bool {
        match self {
            Self::All => true,
            Self::NoEnv => env.is_none(),
            Self::Env(dir) => env == Some(dir.as_str()),
        }
    }

    /// The folder a new session or card should propose, if one environment is chosen.
    pub fn dir(&self) -> Option<&str> {
        match self {
            Self::Env(dir) => Some(dir),
            _ => None,
        }
    }

    /// One-line form saved on the device (`all`, `none`, `env:<folder>`).
    pub fn code(&self) -> String {
        match self {
            Self::All => "all".into(),
            Self::NoEnv => "none".into(),
            Self::Env(dir) => format!("env:{dir}"),
        }
    }

    pub fn from_code(code: &str) -> Self {
        match code.trim() {
            "none" => Self::NoEnv,
            c => c.strip_prefix("env:").filter(|d| !d.is_empty()).map_or(Self::All, |d| Self::Env(d.into())),
        }
    }
}

/// True when `dir` is empty or points to the hub's default `~/.potion/chats` area.
pub fn is_no_environment_dir(dir: &str) -> bool {
    let trimmed = dir.trim();
    if trimmed.is_empty() {
        return true;
    }
    let norm = trimmed.replace('\\', "/");
    let stripped = norm.trim_end_matches('/');
    stripped.ends_with("/.potion/chats") || stripped.contains("/.potion/chats/")
}

/// Environment of a session: the hub's `environment` (`null` = none) or, from an old hub, its folder.
pub fn session_env(s: &SessionSummary) -> Option<&str> {
    let env = match &s.environment {
        Some(env) => env.as_deref(),
        None => Some(s.project_dir.as_str()),
    };
    env.filter(|d| !is_no_environment_dir(d))
}

/// Environment of a card: its `environment` or, from an old hub, its folder.
pub fn card_env(card: &Card) -> &str {
    card.environment.as_deref().unwrap_or(&card.project_dir)
}

/// One environment in the selector: its folder and the name shown.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EnvOption {
    pub dir: String,
    pub label: String,
}

/// The selector's options between «All environments» and «No environment».
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EnvOptions {
    /// Newest first; the chosen one stays even when nothing is left in it.
    pub envs: Vec<EnvOption>,
    /// Some chat has no folder: «No environment» is offered.
    pub has_none: bool,
}

impl EnvOptions {
    pub fn build(sessions: &[SessionSummary], cards: &[Card], chosen: &EnvChoice) -> Self {
        let mut latest: HashMap<&str, i64> = HashMap::new();
        let mut has_none = false;
        let dated = sessions.iter().map(|s| (session_env(s), s.updated_at)).chain(cards.iter().map(|c| (Some(card_env(c)), c.updated_at)));
        for (env, at) in dated {
            match env {
                Some(dir) => {
                    let t = latest.entry(dir).or_insert(at);
                    *t = (*t).max(at);
                }
                None => has_none = true,
            }
        }
        let mut dirs: Vec<(&str, i64)> = latest.into_iter().collect();
        dirs.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
        let mut dirs: Vec<&str> = dirs.into_iter().map(|(d, _)| d).collect();
        if let Some(dir) = chosen.dir().filter(|d| !dirs.contains(d)) {
            dirs.push(dir);
        }
        let envs = dirs.iter().map(|d| EnvOption { dir: d.to_string(), label: env_label(d, &dirs) }).collect();
        Self { envs, has_none }
    }

    /// Name of a chosen environment (`None` for «All» / «No environment», which are translated texts).
    pub fn label_of(&self, choice: &EnvChoice) -> Option<&str> {
        let dir = choice.dir()?;
        self.envs.iter().find(|o| o.dir == dir).map(|o| o.label.as_str())
    }
}

/// Folder name; when another environment has the same one, with the folder above («coding/potion»).
pub fn env_label(dir: &str, all: &[&str]) -> String {
    let name = project_name(dir);
    if !all.iter().any(|o| *o != dir && project_name(o) == name) {
        return name.to_string();
    }
    let parent = dir.trim_end_matches(['/', '\\']).rsplit_once(['/', '\\']).map_or("", |(p, _)| project_name(p));
    if parent.is_empty() { name.to_string() } else { format!("{parent}/{name}") }
}
