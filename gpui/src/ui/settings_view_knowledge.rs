//! SettingsView handlers for Settings → Knowledge: USER.md, each persona's MEMORY.md and the learnings
//! to review (approve, discard, look for new ones).
use crate::i18n::{fill, tr};
use crate::protocol::memory::MemoryProposalDecision;
use crate::protocol::persona::{MEMORY_MAX, USER_MAX};
use crate::ui::inputs::{read_textarea, write_textarea};
use crate::ui::memory::{is_memory_full_error, MemoryHost};
use crate::ui::playful::{react, Moment};
use crate::ui::settings_knowledge::KnowledgeHost;
use crate::ui::settings_view::{SettingsEvent, SettingsView};
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, Window};

impl KnowledgeHost for SettingsView {
    fn knowledge_inputs(&self) -> &crate::ui::inputs::KnowledgeInputs {
        &self.knowledge_inputs
    }

    fn on_save_user(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let text = read_textarea(&self.knowledge_inputs.user_profile, cx);
        if text.chars().count() > USER_MAX {
            self.knowledge.user_error = Some(fill(
                tr("USER.md exceeds {} characters."),
                &[&USER_MAX.to_string()],
            ));
            cx.notify();
            return;
        }
        self.knowledge.user_profile = text.clone();
        self.knowledge.user_error = None;
        let call = self.api.save_user_profile(text);
        cx.spawn_in(window, async move |this, cx| {
            let result = call.await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(_) => {
                        view.knowledge.user_error = None;
                        react(Moment::UserSaved, None, cx);
                    }
                    Err(error) => {
                        window.push_notification(Notification::error(error.to_string()), cx);
                        view.knowledge.user_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_toggle_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>) {
        if self.knowledge.expanded.as_deref() == Some(persona_id.as_str()) {
            self.knowledge.expanded = None;
            self.knowledge.loading = None;
            self.knowledge.memory_error = None;
            cx.notify();
            return;
        }
        if let Some(cached) = self.knowledge.profiles.get(&persona_id).cloned() {
            write_textarea(&self.knowledge_inputs.knowledge_memory, cached.memory, window, cx);
        }
        self.open_knowledge_persona(persona_id, cx);
    }

    fn on_save_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>) {
        let memory = read_textarea(&self.knowledge_inputs.knowledge_memory, cx);
        if memory.chars().count() > MEMORY_MAX {
            self.knowledge.memory_error = Some(fill(
                tr("MEMORY.md exceeds {} characters. Trim it before saving."),
                &[&MEMORY_MAX.to_string()],
            ));
            cx.notify();
            return;
        }
        let Some(mut profile) = self.knowledge.profiles.get(&persona_id).cloned() else {
            return;
        };
        profile.memory = memory;
        self.knowledge.memory_error = None;
        let saved_profile = profile.clone();
        let call = self.personas_api.save(profile, false);
        cx.spawn_in(window, async move |this, cx| {
            let result = call.await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(summary) => {
                        react(Moment::MemorySaved, Some(summary.id.clone()), cx);
                        view.knowledge.profiles.insert(summary.id.clone(), saved_profile);
                        cx.emit(SettingsEvent::PersonaSaved(summary));
                        view.knowledge.memory_error = None;
                    }
                    Err(error) => {
                        view.knowledge.memory_error = Some(error.to_string());
                        window.push_notification(Notification::error(error.to_string()), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl SettingsView {
    pub fn open_knowledge_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.knowledge.expanded = Some(persona_id.clone());
        self.knowledge.memory_error = None;
        if !self.knowledge.profiles.contains_key(&persona_id) {
            self.knowledge.loading = Some(persona_id.clone());
        }
        cx.notify();
        self.refresh_knowledge_persona(persona_id, cx);
    }

    pub fn refresh_knowledge_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        let call = self.personas_api.profile(persona_id.clone());
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update_in(cx, |view, window, cx| {
                if view.knowledge.loading.as_deref() == Some(persona_id.as_str()) {
                    view.knowledge.loading = None;
                }
                match result {
                    Ok(profile) => {
                        if view.knowledge.expanded.as_deref() == Some(persona_id.as_str()) {
                            write_textarea(&view.knowledge_inputs.knowledge_memory, profile.memory.clone(), window, cx);
                        }
                        view.knowledge.profiles.insert(persona_id, profile);
                    }
                    Err(error) => {
                        if view.knowledge.expanded.as_deref() == Some(persona_id.as_str()) {
                            view.knowledge.memory_error = Some(error.to_string());
                        }
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl MemoryHost for SettingsView {
    fn on_run_reflect(&mut self, cx: &mut Context<Self>) {
        let Some(session_id) = self.context.active_session.clone() else {
            self.knowledge.proposals_error =
                Some(tr("Open a session with some activity to look for learnings.").to_string());
            cx.notify();
            return;
        };
        let call = self.api.reflect(session_id);
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(list) => {
                        for proposal in list {
                            view.knowledge.upsert_proposal(proposal);
                        }
                        view.knowledge.proposals_error = None;
                    }
                    Err(error) => {
                        view.knowledge.proposals_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_resolve_proposal(
        &mut self,
        proposal_id: String,
        decision: MemoryProposalDecision,
        cx: &mut Context<Self>,
    ) {
        let proposal_persona_id = self
            .knowledge
            .proposals
            .iter()
            .find(|p| p.id == proposal_id)
            .map(|p| p.persona_id.clone());
        let call = self.api.resolve_proposal(proposal_id, decision);
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(proposal) => {
                        let pid = proposal.persona_id.clone();
                        let moment = match decision {
                            MemoryProposalDecision::Approve if !proposal.replaces.is_empty() => Moment::CompactionApproved,
                            MemoryProposalDecision::Approve => Moment::LearningApproved,
                            _ => Moment::LearningRejected,
                        };
                        react(moment, Some(pid.clone()), cx);
                        view.knowledge.upsert_proposal(proposal);
                        view.knowledge.proposals_error = None;
                        if decision == MemoryProposalDecision::Approve
                            && (view.knowledge.profiles.contains_key(&pid)
                                || view.knowledge.expanded.as_deref() == Some(pid.as_str()))
                        {
                            view.refresh_knowledge_persona(pid, cx);
                        }
                    }
                    Err(error) => {
                        let err_text = error.to_string();
                        if decision == MemoryProposalDecision::Approve
                            && is_memory_full_error(&err_text)
                        {
                            if let Some(pid) = proposal_persona_id {
                                let name = view
                                    .context
                                    .personas
                                    .iter()
                                    .find(|p| p.id == pid)
                                    .map(|p| p.name.clone())
                                    .unwrap_or_else(|| pid.clone());
                                view.knowledge.proposals_error = Some(fill(
                                    tr("MEMORY.md of {} is full: trim it above first"),
                                    &[&name],
                                ));
                                view.open_knowledge_persona(pid, cx);
                                return;
                            }
                        }
                        view.knowledge.proposals_error = Some(err_text);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}

