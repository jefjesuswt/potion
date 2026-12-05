use crate::protocol::debate::Debate;
use crate::protocol::models::{PermissionRequest, SessionSummary};
use crate::protocol::persona::{ModelOption, PersonaSummary};
use crate::protocol::requests::{SessionHistoryPayload, SessionsListPayload};
use crate::protocol::session::SessionEventEnvelope;
use crate::protocol::terminal::BackgroundTask;
use crate::ui::shell::ShellView;
use gpui_kit::Context;
use std::sync::Arc;

impl ShellView {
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
                    v.state.personas = personas.into();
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
            let nodes = client.call::<_, Vec<crate::protocol::nodes::NodeSummary>>("nodes.list", &empty).await.ok();
            let _ = this.update(cx, |v, cx| {
                if let Some(p) = personas { v.state.personas = p.into(); }
                if let Some(s) = sessions { v.state.set_sessions(s); }
                if let Some(m) = models { v.state.models = m.into(); }
                if let Some(d) = debates { v.state.debates = d; }
                if let Some(r) = perms { v.state.permissions = r.into(); }
                if let Some(t) = tasks { v.state.panel.tasks = t; }
                if let Some(n) = nodes { v.state.nodes = n.into(); }
                v.board.update(cx, |b, cx| b.load(cx));
                v.load_questions(
                    None,
                    Some(crate::protocol::questions::QuestionSetStatus::Pending),
                    cx,
                );
                if let Some(sid) = v.state.active_session().map(|s| s.id.clone()) {
                    v.load_history(sid, cx);
                }
                v.plan.update(cx, |p, cx| p.load(cx));
                if v.settings.read(cx).is_at(crate::state::app_state::SettingsSection::Hub)
                {
                    v.refresh_search_status(cx);
                    v.settings.update(cx, |s, cx| crate::ui::settings_pairing::PairingHost::on_refresh_pairing(s, cx));
                }
                cx.notify();
            });
        })
        .detach();
    }
}
