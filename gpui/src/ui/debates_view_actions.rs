//! Handlers de DebatesView: empezar, cerrar, intervenir y el resultado (0047).
use crate::protocol::board_requests::{
    DebateClosePayload, DebateOutcomeRedraftPayload, DebateOutcomeResolvePayload,
    DebateOutcomeUpdatePayload, DebateStartPayload, DebateSteerPayload,
};
use crate::protocol::debate::DebateOutcomeDecision;
use crate::protocol::persona::PersonaSummary;
use crate::ui::debate_outcome_edit::OutcomeEditorState;
use crate::ui::debates::{build_goal, resolved_moderator_id, DebateDraftState, DebateHost};
use crate::ui::debates_view::{DebateEvent, DebatesView};
use gpui_kit::{Context, Window};
use std::rc::Rc;

impl DebateHost for DebatesView {
    fn debate_draft(&self) -> &DebateDraftState {
        &self.draft
    }

    fn debate_draft_mut(&mut self) -> &mut DebateDraftState {
        &mut self.draft
    }

    fn on_start_debate(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let question = self.draft.question_input.read(cx).value().to_string();
        let topic_raw = self.draft.topic_input.read(cx).value().to_string();
        let options = self.draft.option_values(cx);
        let selected: Vec<&PersonaSummary> = self
            .context
            .personas
            .iter()
            .filter(|p| self.draft.selected_personas.contains(&p.id))
            .collect();
        let project_dir = self.context.project_dir.clone().filter(|d| !d.trim().is_empty());
        let Some(goal) = build_goal(
            self.draft.goal_kind,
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
            resolved_moderator_id(&selected, self.draft.moderator_id.as_deref())
                .map(str::to_string);
        let max_turns = self.draft.max_turns;
        self.draft.start_error = None;
        cx.notify();

        let api = Rc::clone(&self.api);
        cx.spawn_in(window, async move |this, cx| {
            let payload = DebateStartPayload {
                topic,
                persona_ids,
                max_turns,
                project_dir,
                goal,
                moderator_id,
            };
            let res = api.start(payload).await;
            let _ = this.update_in(cx, |v, window, cx| {
                match res {
                    Ok(d) => {
                        v.draft.reset_after_start(window, cx);
                        cx.emit(DebateEvent::Started(d));
                    }
                    Err(err) => {
                        v.draft.start_error = Some(err.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_close_debate(&mut self, debate_id: String, with_outcome: bool, cx: &mut Context<Self>) {
        let api = Rc::clone(&self.api);
        cx.spawn(async move |this, cx| {
            let payload = DebateClosePayload { debate_id, with_outcome };
            if let Ok(d) = api.close(payload).await {
                let _ = this.update(cx, |_, cx| {
                    cx.emit(DebateEvent::Updated(d));
                    cx.notify();
                });
            }
        })
        .detach();
    }

    fn on_steer_debate(&mut self, debate_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.draft.steer_input.read(cx).value().to_string();
        if text.trim().is_empty() {
            return;
        }
        self.draft.steer_input.update(cx, |s, cx| s.set_value("", window, cx));
        let api = Rc::clone(&self.api);
        cx.spawn(async move |this, cx| {
            let payload = DebateSteerPayload { debate_id, text, extra_turns: None };
            if let Ok(d) = api.steer(payload).await {
                let _ = this.update(cx, |_, cx| {
                    cx.emit(DebateEvent::Updated(d));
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
        self.draft.outcome_busy = true;
        self.draft.outcome_error = None;
        cx.notify();
        let api = Rc::clone(&self.api);
        cx.spawn(async move |this, cx| {
            let payload = DebateOutcomeRedraftPayload { debate_id };
            let res = api.redraft_outcome(payload).await;
            let _ = this.update(cx, |v, cx| {
                v.draft.outcome_busy = false;
                match res {
                    Ok(d) => cx.emit(DebateEvent::Updated(d)),
                    Err(err) => v.draft.outcome_error = Some(err.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_edit_outcome(&mut self, debate_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let draft = self
            .context
            .debate
            .iter()
            .find(|d| d.id == debate_id)
            .and_then(|d| d.outcome.as_ref())
            .and_then(|o| o.draft.as_ref())
            .cloned();
        if let Some(dr) = draft {
            self.draft.outcome_error = None;
            self.draft.outcome_editor =
                Some(OutcomeEditorState::from_draft(debate_id, &dr, window, cx));
            cx.notify();
        }
    }

    fn on_save_outcome_edit(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        let Some((debate_id, draft)) = self
            .draft
            .outcome_editor
            .as_ref()
            .map(|ed| (ed.debate_id.clone(), ed.to_draft(cx)))
        else {
            return;
        };
        self.draft.outcome_busy = true;
        if let Some(ed) = self.draft.outcome_editor.as_mut() {
            ed.error = None;
        }
        cx.notify();
        let api = Rc::clone(&self.api);
        cx.spawn(async move |this, cx| {
            let payload = DebateOutcomeUpdatePayload { debate_id, draft };
            let res = api.update_outcome(payload).await;
            let _ = this.update(cx, |v, cx| {
                v.draft.outcome_busy = false;
                match res {
                    Ok(d) => {
                        v.draft.outcome_editor = None;
                        v.draft.outcome_error = None;
                        cx.emit(DebateEvent::Updated(d));
                    }
                    Err(err) => {
                        if let Some(ed) = v.draft.outcome_editor.as_mut() {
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
        self.draft.outcome_editor = None;
        cx.notify();
    }

    fn on_open_board_from_debate(&mut self, cx: &mut Context<Self>) {
        cx.emit(DebateEvent::OpenBoard);
    }
}

impl DebatesView {
    fn resolve_debate_outcome(
        &mut self,
        debate_id: String,
        decision: DebateOutcomeDecision,
        cx: &mut Context<Self>,
    ) {
        self.draft.outcome_busy = true;
        self.draft.outcome_error = None;
        cx.notify();
        let api = Rc::clone(&self.api);
        cx.spawn(async move |this, cx| {
            let payload = DebateOutcomeResolvePayload { debate_id, decision };
            let res = api.resolve_outcome(payload).await;
            let _ = this.update(cx, |v, cx| {
                v.draft.outcome_busy = false;
                match res {
                    Ok(d) => {
                        v.draft.outcome_editor = None;
                        cx.emit(DebateEvent::Updated(d));
                    }
                    Err(err) => v.draft.outcome_error = Some(err.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }
}
