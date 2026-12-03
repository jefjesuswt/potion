use crate::protocol::debate::Debate;
use crate::protocol::models::{PermissionRequest, SessionSummary};
use crate::protocol::persona::{ModelOption, PersonaSummary};
use crate::protocol::requests::{SessionHistoryPayload, SessionsListPayload};
use crate::protocol::session::SessionEventEnvelope;
use crate::protocol::terminal::BackgroundTask;
use crate::ui::board::view::{BoardContext, BoardEvent};
use crate::protocol::HubMessage;
use crate::ui::shell::ShellView;
use gpui_kit::Context;
use std::sync::Arc;

impl ShellView {
    /// The Board entity with what it shows from the rest of the app (personas, sessions, permissions…).
    pub(crate) fn show_board(&mut self, width: f32, cx: &mut Context<Self>) -> gpui_kit::AnyElement {
        let context = BoardContext {
            personas: self.state.personas.clone(),
            sessions: self.state.sessions.clone(),
            permissions: self.state.permissions.clone(),
            questions: self.state.questions.clone(),
            width,
            dark: self.state.dark_mode,
            active_project: self.state.active_session().map(|s| s.project_dir.clone()).filter(|d| !d.is_empty()),
            recent_project: self.state.recent_folders().into_iter().next(),
        };
        self.board.update(cx, |b, _| b.set_context(context));
        gpui_kit::IntoElement::into_any_element(self.board.clone())
    }

    /// The Routines entity with the personas that can run a routine and the theme.
    pub(crate) fn show_routines(&mut self, cx: &mut Context<Self>) -> gpui_kit::AnyElement {
        let (personas, dark) = (self.state.personas.clone(), self.state.dark_mode);
        self.routines.update(cx, |r, _| r.set_context(personas, dark));
        gpui_kit::IntoElement::into_any_element(self.routines.clone())
    }

    /// Hub messages a feature entity owns the state for (the rest goes to `AppState`).
    pub(crate) fn fan_out_to_features(&mut self, msg: &HubMessage, cx: &mut Context<Self>) {
        match msg {
            HubMessage::BoardChanged(card) => self.board.update(cx, |b, cx| b.apply_card(card.clone(), cx)),
            HubMessage::RoutineChanged(routine) => self.routines.update(cx, |r, cx| r.apply_changed(routine.clone(), cx)),
            HubMessage::RoutineDeleted { routine_id } => self.routines.update(cx, |r, cx| r.apply_deleted(routine_id, cx)),
            _ => {}
        }
    }

    /// What the Board asks of the rest of the app.
    pub(crate) fn on_board_event(&mut self, event: &BoardEvent, cx: &mut Context<Self>) {
        match event {
            BoardEvent::OpenSession(session_id) => {
                self.state.nav.open_session(session_id.clone());
                cx.notify();
                self.load_history(session_id.clone(), cx);
            }
            BoardEvent::SessionStarted(session) => {
                self.state.upsert_session(session.clone());
                cx.notify();
            }
        }
    }

    pub fn load_history(&self, session_id: String, cx: &mut Context<Self>) {
        let session_id_for_questions = session_id.clone();
        let client = Arc::clone(&self.client);
        let after_seq =
            self.state.transcripts.get(&session_id).map(|t| t.last_seq).filter(|&s| s > 0);
        cx.spawn(async move |this, cx| {
            let payload = SessionHistoryPayload {
                session_id: session_id.clone(),
                after_seq,
                limit: Some(200),
            };
            if let Ok(envs) =
                client.call::<_, Vec<SessionEventEnvelope>>("session.history", &payload).await
            {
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
            let sessions = client
                .call::<_, Vec<SessionSummary>>("sessions.list", &SessionsListPayload::default())
                .await
                .ok();
            let models = client.call::<_, Vec<ModelOption>>("models.list", &empty).await.ok();
            let debates = client.call::<_, Vec<Debate>>("debates.list", &empty).await.ok();
            let perms = client.call::<_, Vec<PermissionRequest>>("permissions.list", &empty).await.ok();
            let tasks = client.call::<_, Vec<BackgroundTask>>("tasks.list", &empty).await.ok();
            let _ = this.update(cx, |v, cx| {
                if let Some(p) = personas { v.state.personas = p; }
                if let Some(s) = sessions { v.state.set_sessions(s); }
                if let Some(m) = models { v.state.models = m; }
                if let Some(d) = debates { v.state.debates = d; }
                if let Some(r) = perms { v.state.permissions = r; }
                if let Some(t) = tasks { v.state.panel.tasks = t; }
                v.board.update(cx, |b, cx| b.load(cx));
                v.load_questions(
                    None,
                    Some(crate::protocol::questions::QuestionSetStatus::Pending),
                    cx,
                );
                if let Some(sid) = v.state.active_session().map(|s| s.id.clone()) {
                    v.load_history(sid, cx);
                }
                v.load_plans(cx);
                if v.state.nav.is_settings_at(crate::state::app_state::SettingsSection::Hub)
                {
                    v.refresh_search_status(cx);
                    crate::ui::settings_pairing::PairingHost::on_refresh_pairing(v, cx);
                }
                cx.notify();
            });
        })
        .detach();
    }
}
