pub use super::navigator::Navigator;
pub use super::routes::{AppRoute, SettingsSection};
use super::panel_state::PanelState;
use super::questions_state::QuestionsState;
use super::services_state::ServicesState;
use super::session_activity::{ActivityTracker, SessionActivity};
use super::transcript::Transcript;
use crate::client::ConnectionState;
use crate::protocol::debate::Debate;
use crate::protocol::models::{
    NoticeLevel, PermissionRequest, Quota, SessionState, SessionSummary,
};
use crate::protocol::persona::{ModelOption, PersonaSummary};
use crate::protocol::session::{SessionEvent, SessionEventEnvelope};
use crate::protocol::HubMessage;
use std::collections::HashMap;
use std::rc::Rc;

#[derive(Debug, Default)]
pub struct StateEffects {
    pub refresh_sessions: bool,
    pub refresh_changes_for: Option<String>,
    pub notice: Option<(NoticeLevel, String)>,
}

/// Pure application state mirror of `PotionGraph` repositories needed in Phase 1.
///
/// The lists the feature entities also show (personas, sessions, models, permissions, questions) are
/// shared (`Rc`): handing them to an entity is a reference count, and a change copies only while an
/// entity still holds the old version (`Rc::make_mut`).
#[derive(Debug)]
pub struct AppState {
    pub connection: ConnectionState,
    pub dark_mode: bool,
    pub personas: Rc<Vec<PersonaSummary>>,
    pub sessions: Rc<Vec<SessionSummary>>,
    pub models: Rc<Vec<ModelOption>>,
    pub transcripts: HashMap<String, Transcript>,
    pub activities: HashMap<String, ActivityTracker>,
    pub permissions: Rc<Vec<PermissionRequest>>,
    pub debates: Vec<Debate>,
    pub quota: Option<Quota>,
    /// Route, settings overlay and new-chat draft (the only place that changes them).
    pub nav: Navigator,
    pub panel: PanelState,
    pub questions: Rc<QuestionsState>,
    pub artifacts: crate::state::artifacts_state::ArtifactsState,
    pub services: ServicesState,
    /// Machines paired with the hub (nodes); empty when the hub works alone.
    pub nodes: Rc<Vec<crate::protocol::nodes::NodeSummary>>,
}

impl AppState {
    pub fn new(connection: ConnectionState) -> Self {
        Self {
            connection,
            dark_mode: true,
            personas: Rc::default(),
            sessions: Rc::default(),
            models: Rc::default(),
            transcripts: HashMap::new(),
            activities: HashMap::new(),
            permissions: Rc::default(),
            debates: Vec::new(),
            quota: None,
            nav: Navigator::default(),
            panel: PanelState::default(),
            questions: Rc::default(),
            artifacts: Default::default(),
            services: ServicesState::default(),
            nodes: Rc::default(),
        }
    }

    /// Recent project folders of the hub's machine, excluding the hub's default chats folder.
    pub fn recent_folders(&self) -> Vec<String> {
        self.recent_folders_on(None)
    }

    /// Recent project folders of the machine `node_id` (`None` = the hub's).
    pub fn recent_folders_on(&self, node_id: Option<&str>) -> Vec<String> {
        recent_folders_from(self.sessions.iter().filter(|s| s.node_id.as_deref() == node_id).map(|s| s.project_dir.as_str()))
    }

    pub fn set_sessions(&mut self, mut list: Vec<SessionSummary>) {
        list.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
        self.sessions = Rc::new(list);
        if let Some(first) = self.sessions.first() {
            self.nav.default_to_session(&first.id);
        }
    }

    pub fn upsert_session(&mut self, s: SessionSummary) {
        let sessions = Rc::make_mut(&mut self.sessions);
        sessions.retain(|x| x.id != s.id);
        sessions.insert(0, s);
        sessions.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    }

    pub fn upsert_debate(&mut self, d: Debate) {
        if let Some(existing) = self.debates.iter_mut().find(|x| x.id == d.id) {
            *existing = d;
        } else {
            self.debates.insert(0, d);
        }
    }

    pub fn remove_permission(&mut self, request_id: &str) {
        Rc::make_mut(&mut self.permissions).retain(|p| p.request_id != request_id);
    }

    pub fn set_history(&mut self, session_id: &str, envs: &[SessionEventEnvelope]) {
        self.transcripts.entry(session_id.to_string()).or_default().reduce_all(envs);
        self.activities.entry(session_id.to_string()).or_default().apply_all(envs);
    }

    pub fn session_activity(&self, s: &SessionSummary, now_ms: i64) -> SessionActivity {
        let waiting = self.permissions.iter().any(|p| p.session_id == s.id)
            || self.questions.pending_for(&s.id) > 0;
        self.activities
            .get(&s.id)
            .map_or_else(|| ActivityTracker::default().resolve(s.state, waiting, now_ms), |t| t.resolve(s.state, waiting, now_ms))
    }

    pub fn active_session(&self) -> Option<&SessionSummary> {
        match self.nav.route() {
            AppRoute::Chat {
                session_id: Some(id),
                ..
            } => self.sessions.iter().find(|s| &s.id == id),
            _ => None,
        }
    }

    pub fn active_persona(&self) -> Option<&PersonaSummary> {
        match self.nav.route() {
            AppRoute::Chat {
                session_id: Some(id),
                ..
            } => self
                .sessions
                .iter()
                .find(|s| &s.id == id)
                .and_then(|s| self.personas.iter().find(|p| p.id == s.persona_id)),
            AppRoute::Chat {
                persona_id: Some(pid),
                ..
            } => self.personas.iter().find(|p| &p.id == pid),
            _ => None,
        }
    }

    pub fn active_debate(&self) -> Option<&Debate> {
        match self.nav.route() {
            AppRoute::Debate {
                debate_id: Some(id),
            } => self.debates.iter().find(|d| &d.id == id),
            _ => None,
        }
    }

    pub fn apply_hub_message(&mut self, msg: HubMessage) -> StateEffects {
        let mut effects = StateEffects::default();
        match msg {
            HubMessage::Welcome { quota, .. } => {
                self.permissions = Rc::default();
                if let Some(q) = quota {
                    self.quota = Some(q);
                }
            }
            HubMessage::Status {
                session_id,
                state,
                title,
                settings,
            } => {
                if let Some(s) = Rc::make_mut(&mut self.sessions).iter_mut().find(|s| s.id == session_id) {
                    s.state = state;
                    if let Some(t) = title {
                        s.title = t;
                    }
                    if let Some(st) = settings {
                        s.model = st.model;
                        s.effort = st.effort;
                        s.permission_mode = st.permission_mode;
                    }
                } else {
                    effects.refresh_sessions = true;
                }
            }
            HubMessage::Event(env) => {
                let sid = env.session_id.clone();
                let turn_ended = matches!(env.event, SessionEvent::TurnEnd { .. });
                let sessions = Rc::make_mut(&mut self.sessions);
                if let Some(s) = sessions.iter_mut().find(|s| s.id == sid) {
                    apply_session_preview(s, env.ts, &env.event);
                    sessions.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
                } else {
                    effects.refresh_sessions = true;
                }
                if turn_ended && self.active_session().is_some_and(|s| s.id == sid) {
                    effects.refresh_changes_for = Some(sid.clone());
                }
                let live_ts = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map_or(env.ts, |d| d.as_millis() as i64);
                self.activities.entry(sid.clone()).or_default().apply(env.seq, live_ts, &env.event);
                self.transcripts.entry(sid).or_default().reduce(&env);
            }
            HubMessage::PermissionRequested(req) => {
                let permissions = Rc::make_mut(&mut self.permissions);
                permissions.retain(|p| p.request_id != req.request_id);
                permissions.push(req);
            }
            HubMessage::PermissionResolved { request_id, .. } => {
                self.remove_permission(&request_id);
            }
            HubMessage::QuotaChanged(q) => self.quota = Some(q),
            HubMessage::DebateChanged(d) => self.upsert_debate(d),
            HubMessage::TerminalOutput { terminal_id, data } => {
                self.panel.feed_output(&terminal_id, &data);
            }
            HubMessage::TerminalExit { terminal_id, .. } => {
                self.panel.mark_exit(&terminal_id);
            }
            HubMessage::TaskChanged(task) => self.panel.upsert_task(task),
            HubMessage::PersonasChanged(personas) => self.personas = Rc::new(personas),
            HubMessage::NodesChanged(nodes) => self.nodes = Rc::new(nodes),
            HubMessage::QuestionsChanged(set) => Rc::make_mut(&mut self.questions).upsert(set),
            HubMessage::BrowserChanged(state) => {
                self.artifacts.apply_state(&state);
                self.panel.browser.apply_state(state);
            }
            HubMessage::BrowserFrame(frame) => {
                if !self.artifacts.apply_frame(&frame) {
                    self.panel.browser.apply_frame(frame);
                }
            }
            HubMessage::ArtifactChanged(artifact) => self.artifacts.upsert(artifact),
            HubMessage::SessionConnectors(s) => drop(self.panel.connectors.insert(s.session_id, s.connectors)),
            HubMessage::SessionCrew(c) => drop(self.panel.crew.insert(c.session_id.clone(), c)),
            HubMessage::Notice { level, message } => {
                effects.notice = Some((level, message));
            }
            HubMessage::Error {
                reply_to: None,
                code,
                message,
            } => {
                effects.notice = Some((NoticeLevel::Error, format!("{code}: {message}")));
            }
            _ => {}
        }
        effects
    }
}

/// Distinct recent project folders (max 5), skipping empty paths and `<home>/.potion/chats`
/// (exact parity with Compose `Environment.kt::recentFolders`).
pub fn recent_folders_from<'a>(dirs: impl IntoIterator<Item = &'a str>) -> Vec<String> {
    let mut out = Vec::new();
    for dir in dirs {
        let trimmed = dir.trim();
        if trimmed.is_empty() {
            continue;
        }
        let norm = trimmed.replace('\\', "/");
        if norm.trim_end_matches('/').ends_with("/.potion/chats") {
            continue;
        }
        if !out.iter().any(|existing: &String| existing == trimmed) {
            out.push(trimmed.to_string());
            if out.len() >= 5 {
                break;
            }
        }
    }
    out
}

fn apply_session_preview(s: &mut SessionSummary, ts: i64, event: &SessionEvent) {
    s.updated_at = s.updated_at.max(ts);
    let preview_src = match event {
        SessionEvent::UserMessage { text, .. } | SessionEvent::Text { text, .. } => Some(text),
        _ => None,
    };
    if let Some(text) = preview_src {
        s.preview = Some(text.chars().take(200).collect());
    }
    if matches!(event, SessionEvent::RuntimeError { .. }) {
        s.state = SessionState::Error;
    }
}
