use crate::protocol::board::Card;
use crate::protocol::board_requests::{
    BoardGetPayload, DebateClosePayload, DebateStartPayload, DebateSteerPayload,
};
use crate::protocol::debate::Debate;
use crate::protocol::models::{PermissionRequest, SessionSummary};
use crate::protocol::persona::{ModelOption, PersonaSummary};
use crate::protocol::requests::{SessionHistoryPayload, SessionsListPayload};
use crate::protocol::session::SessionEventEnvelope;
use crate::protocol::terminal::BackgroundTask;
use crate::state::app_state::AppRoute;
use crate::ui::debates::{DebateDraftState, DebateHost};
use crate::ui::shell::ShellView;
use gpui_kit::{Context, Window};
use std::sync::Arc;

impl DebateHost for ShellView {
    fn debate_draft(&self) -> &DebateDraftState {
        &self.debate_draft
    }

    fn debate_draft_mut(&mut self) -> &mut DebateDraftState {
        &mut self.debate_draft
    }

    fn on_start_debate(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let topic = self.debate_draft.topic_input.read(cx).value().to_string();
        if topic.trim().is_empty() || self.debate_draft.selected_personas.len() < 2 {
            return;
        }
        let persona_ids: Vec<String> = self.debate_draft.selected_personas.iter().cloned().collect();
        let max_turns = self.debate_draft.max_turns;
        self.debate_draft.topic_input.update(cx, |s, cx| s.set_value("", window, cx));
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = DebateStartPayload { topic, persona_ids, max_turns, project_dir: None };
            if let Ok(d) = client.call::<_, Debate>("debate.start", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.route = AppRoute::Debate { debate_id: Some(d.id.clone()) };
                    v.state.upsert_debate(d);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_close_debate(&mut self, debate_id: String, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Ok(d) = client.call::<_, Debate>("debate.close", &DebateClosePayload { debate_id }).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.upsert_debate(d);
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_steer_debate(&mut self, debate_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.debate_draft.steer_input.read(cx).value().to_string();
        if text.trim().is_empty() {
            return;
        }
        self.debate_draft.steer_input.update(cx, |s, cx| s.set_value("", window, cx));
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = DebateSteerPayload { debate_id, text, extra_turns: None };
            if let Ok(d) = client.call::<_, Debate>("debate.steer", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.upsert_debate(d);
                    cx.notify();
                });
            }
        })
        .detach();
    }
}

impl ShellView {
    pub fn load_history(&self, session_id: String, cx: &mut Context<Self>) {
        let session_id_for_questions = session_id.clone();
        let client = Arc::clone(&self.client);
        let after_seq = self.state.transcripts.get(&session_id).map(|t| t.last_seq).filter(|&s| s > 0);
        cx.spawn(async move |this, cx| {
            let payload = SessionHistoryPayload {
                session_id: session_id.clone(),
                after_seq,
                limit: Some(200),
            };
            if let Ok(envs) = client.call::<_, Vec<SessionEventEnvelope>>("session.history", &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.set_history(&session_id, &envs);
                    cx.notify();
                });
            }
        })
        .detach();
        self.load_questions(Some(session_id_for_questions.clone()), None, cx);
        self.load_session_changes(session_id_for_questions, cx);
    }

    pub fn refresh_personas(&self, cx: &mut Context<Self>) {
        if !matches!(self.state.connection, crate::client::ConnectionState::Connected { .. }) {
            return;
        }
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let empty = serde_json::json!({});
            if let Ok(personas) = client.call::<_, Vec<PersonaSummary>>("personas.list", &empty).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.personas = personas;
                    cx.notify();
                });
            }
        })
        .detach();
    }

    pub fn refresh_on_connect(&self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let empty = serde_json::json!({});
            let personas = client.call::<_, Vec<PersonaSummary>>("personas.list", &empty).await.ok();
            let sessions = client.call::<_, Vec<SessionSummary>>("sessions.list", &SessionsListPayload::default()).await.ok();
            let models = client.call::<_, Vec<ModelOption>>("models.list", &empty).await.ok();
            let debates = client.call::<_, Vec<Debate>>("debates.list", &empty).await.ok();
            let perms = client.call::<_, Vec<PermissionRequest>>("permissions.list", &empty).await.ok();
            let tasks = client.call::<_, Vec<BackgroundTask>>("tasks.list", &empty).await.ok();
            let cards = client.call::<_, Vec<Card>>("board.get", &BoardGetPayload::default()).await.ok();
            let _ = this.update(cx, |v, cx| {
                if let Some(p) = personas { v.state.personas = p; }
                if let Some(s) = sessions { v.state.set_sessions(s); }
                if let Some(m) = models { v.state.models = m; }
                if let Some(d) = debates { v.state.debates = d; }
                if let Some(r) = perms { v.state.permissions = r; }
                if let Some(t) = tasks { v.state.panel.tasks = t; }
                if let Some(c) = cards { v.state.board.set_cards(c); }
                v.load_questions(None, Some(crate::protocol::questions::QuestionSetStatus::Pending), cx);
                if let Some(sid) = v.state.active_session().map(|s| s.id.clone()) {
                    v.load_history(sid, cx);
                }
                v.load_plans(cx);
                if v.state.settings_open
                    && v.state.settings_section == crate::state::app_state::SettingsSection::Hub
                {
                    v.refresh_search_status(cx);
                    crate::ui::settings::SettingsHost::on_refresh_pairing(v, cx);
                }
                cx.notify();
            });
        })
        .detach();
    }
}
