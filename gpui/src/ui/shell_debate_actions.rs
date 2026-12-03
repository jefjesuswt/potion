//! Acciones de debates de la shell: empezar, cerrar, intervenir y el resultado (0047).
use crate::protocol::board_requests::{
    DebateClosePayload, DebateOutcomeRedraftPayload, DebateOutcomeResolvePayload,
    DebateOutcomeUpdatePayload, DebateStartPayload, DebateSteerPayload,
};
use crate::protocol::debate::{Debate, DebateOutcomeDecision};
use crate::protocol::persona::PersonaSummary;
use crate::state::app_state::AppRoute;
use crate::ui::debate_outcome_edit::OutcomeEditorState;
use crate::ui::debates::{build_goal, resolved_moderator_id, DebateDraftState, DebateHost};
use crate::ui::shell::ShellView;
use crate::ui::sidebar::SidebarHost;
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
        let question = self.debate_draft.question_input.read(cx).value().to_string();
        let topic_raw = self.debate_draft.topic_input.read(cx).value().to_string();
        let options = self.debate_draft.option_values(cx);
        let selected: Vec<&PersonaSummary> = self
            .state
            .personas
            .iter()
            .filter(|p| self.debate_draft.selected_personas.contains(&p.id))
            .collect();
        let project_dir = self.state.nav.draft_project_dir().map(str::to_string).filter(|d| !d.trim().is_empty());
        let Some(goal) = build_goal(
            self.debate_draft.goal_kind,
            &question,
            &options,
            project_dir.as_deref(),
            selected.len(),
        ) else {
            return;
        };
        let topic = if topic_raw.trim().is_empty() {
            question.trim().to_string()
        } else {
            topic_raw.trim().to_string()
        };
        let persona_ids: Vec<String> = selected.iter().map(|p| p.id.clone()).collect();
        let moderator_id =
            resolved_moderator_id(&selected, self.debate_draft.moderator_id.as_deref())
                .map(str::to_string);
        let max_turns = self.debate_draft.max_turns;
        self.debate_draft.start_error = None;
        cx.notify();

        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let payload = DebateStartPayload {
                topic,
                persona_ids,
                max_turns,
                project_dir,
                goal,
                moderator_id,
            };
            let res = client.call::<_, Debate>("debate.start", &payload).await;
            let _ = this.update_in(cx, |v, window, cx| {
                match res {
                    Ok(d) => {
                        v.debate_draft.reset_after_start(window, cx);
                        v.state.nav.navigate(AppRoute::Debate { debate_id: Some(d.id.clone()) });
                        v.state.upsert_debate(d);
                    }
                    Err(err) => {
                        v.debate_draft.start_error = Some(err.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_close_debate(&mut self, debate_id: String, with_outcome: bool, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = DebateClosePayload { debate_id, with_outcome };
            if let Ok(d) = client.call::<_, Debate>("debate.close", &payload).await {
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

    fn on_approve_outcome(&mut self, debate_id: String, cx: &mut Context<Self>) {
        self.resolve_debate_outcome(debate_id, DebateOutcomeDecision::Approve, cx);
    }

    fn on_discard_outcome(&mut self, debate_id: String, cx: &mut Context<Self>) {
        self.resolve_debate_outcome(debate_id, DebateOutcomeDecision::Discard, cx);
    }

    fn on_redraft_outcome(&mut self, debate_id: String, cx: &mut Context<Self>) {
        self.debate_draft.outcome_busy = true;
        self.debate_draft.outcome_error = None;
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = DebateOutcomeRedraftPayload { debate_id };
            let res = client.call::<_, Debate>("debate.outcome.redraft", &payload).await;
            let _ = this.update(cx, |v, cx| {
                v.debate_draft.outcome_busy = false;
                match res {
                    Ok(d) => v.state.upsert_debate(d),
                    Err(err) => v.debate_draft.outcome_error = Some(err.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_edit_outcome(&mut self, debate_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let draft = self
            .state
            .debates
            .iter()
            .find(|d| d.id == debate_id)
            .and_then(|d| d.outcome.as_ref())
            .and_then(|o| o.draft.as_ref())
            .cloned();
        if let Some(dr) = draft {
            self.debate_draft.outcome_error = None;
            self.debate_draft.outcome_editor =
                Some(OutcomeEditorState::from_draft(debate_id, &dr, window, cx));
            cx.notify();
        }
    }

    fn on_save_outcome_edit(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        let Some((debate_id, draft)) = self
            .debate_draft
            .outcome_editor
            .as_ref()
            .map(|ed| (ed.debate_id.clone(), ed.to_draft(cx)))
        else {
            return;
        };
        self.debate_draft.outcome_busy = true;
        if let Some(ed) = self.debate_draft.outcome_editor.as_mut() {
            ed.error = None;
        }
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = DebateOutcomeUpdatePayload { debate_id, draft };
            let res = client.call::<_, Debate>("debate.outcome.update", &payload).await;
            let _ = this.update(cx, |v, cx| {
                v.debate_draft.outcome_busy = false;
                match res {
                    Ok(d) => {
                        v.debate_draft.outcome_editor = None;
                        v.debate_draft.outcome_error = None;
                        v.state.upsert_debate(d);
                    }
                    Err(err) => {
                        if let Some(ed) = v.debate_draft.outcome_editor.as_mut() {
                            ed.error = Some(err.to_string());
                        }
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_cancel_outcome_edit(&mut self, cx: &mut Context<Self>) {
        self.debate_draft.outcome_editor = None;
        cx.notify();
    }

    fn on_open_board_from_debate(&mut self, cx: &mut Context<Self>) {
        SidebarHost::on_navigate(self, AppRoute::Board, cx);
    }
}

impl ShellView {
    fn resolve_debate_outcome(
        &mut self,
        debate_id: String,
        decision: DebateOutcomeDecision,
        cx: &mut Context<Self>,
    ) {
        self.debate_draft.outcome_busy = true;
        self.debate_draft.outcome_error = None;
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = DebateOutcomeResolvePayload { debate_id, decision };
            let res = client.call::<_, Debate>("debate.outcome.resolve", &payload).await;
            let _ = this.update(cx, |v, cx| {
                v.debate_draft.outcome_busy = false;
                match res {
                    Ok(d) => {
                        v.debate_draft.outcome_editor = None;
                        v.state.upsert_debate(d);
                    }
                    Err(err) => v.debate_draft.outcome_error = Some(err.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }
}
