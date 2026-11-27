use crate::protocol::eval::EvalResult;
use crate::protocol::persona::{PersonaProfile, PersonaSummary};
use crate::protocol::requests::{EvalsListPayload, PersonaIdPayload, PersonaSavePayload};
use crate::protocol::routine::Routine;
use crate::ui::phase4_helpers::{apply_profile_inputs, fill_persona_inputs, new_persona_draft};
use crate::ui::personas::{render_personas_area, PersonasHost};
use crate::ui::routines::render_routines_area;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, IntoElement, Window};
use std::sync::Arc;

impl PersonasHost for ShellView {
    fn persona_inputs(&self) -> &crate::ui::phase4_inputs::Phase4Inputs {
        &self.phase4_inputs
    }

    fn on_new_persona(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let profile = new_persona_draft(&self.state);
        fill_persona_inputs(&self.phase4_inputs, &profile, window, cx);
        self.state.phase4.creating_persona = true;
        self.state.phase4.clear_evals();
        self.state.phase4.editing_persona = Some(profile);
        cx.notify();
    }

    fn on_edit_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.state.phase4.creating_persona = false;
        self.state.phase4.editing_persona = None;
        self.state.phase4.begin_evals();
        cx.notify();
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let profile = client
                .call::<_, PersonaProfile>(
                    "persona.get",
                    &PersonaIdPayload {
                        persona_id: persona_id.clone(),
                    },
                )
                .await;
            let evals = client
                .call::<_, Vec<EvalResult>>(
                    "evals.list",
                    &EvalsListPayload {
                        persona_id: Some(persona_id),
                    },
                )
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                if let Ok(profile) = profile {
                    fill_persona_inputs(&view.phase4_inputs, &profile, window, cx);
                    view.state.phase4.editing_persona = Some(profile);
                }
                match evals {
                    Ok(list) => view.state.phase4.set_evals(list),
                    Err(_) => view
                        .state
                        .phase4
                        .fail_evals("Couldn't load evals.".to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_change_persona(&mut self, change: crate::ui::persona_change::PersonaChange, cx: &mut Context<Self>) {
        crate::ui::persona_change::apply(&mut self.state.phase4, change, &self.state.models);
        cx.notify();
    }

    fn on_toggle_persona_reflect(&mut self, checked: bool, cx: &mut Context<Self>) {
        if let Some(profile) = self.state.phase4.editing_persona.as_mut() {
            profile.reflect = checked;
        }
        cx.notify();
    }

    fn on_save_persona(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(mut profile) = self.state.phase4.editing_persona.clone() else {
            return;
        };
        let create = self.state.phase4.creating_persona;
        apply_profile_inputs(&mut profile, &self.phase4_inputs, cx);
        if profile.id.is_empty() || profile.model.is_empty() {
            return;
        }
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let payload = PersonaSavePayload { profile, create };
            let result = client
                .call::<_, PersonaSummary>("persona.save", &payload)
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(summary) => {
                        view.state.personas.retain(|p| p.id != summary.id);
                        view.state.personas.push(summary);
                        view.state.phase4.editing_persona = None;
                        view.state.phase4.creating_persona = false;
                        view.state.phase4.clear_evals();
                    }
                    Err(error) => {
                        window.push_notification(Notification::error(error.to_string()), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl ShellView {
    pub fn render_phase4_route(&mut self, cx: &mut Context<Self>) -> gpui_kit::AnyElement {
        match self.state.route.clone() {
            crate::state::app_state::AppRoute::Personas => {
                render_personas_area(self, &self.state, cx).into_any_element()
            }
            crate::state::app_state::AppRoute::Routines => {
                render_routines_area(self, &self.state, cx).into_any_element()
            }
            crate::state::app_state::AppRoute::Memory => {
                crate::ui::memory::render_memory_area(self, &self.state, cx).into_any_element()
            }
            crate::state::app_state::AppRoute::Permissions => {
                crate::ui::permissions::render_permissions_area::<Self>(&self.state, cx).into_any_element()
            }
            _ => crate::ui::settings::render_settings_area(self, &self.state, cx)
                .into_any_element(),
        }
    }

    pub fn load_routines(&mut self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = crate::protocol::board_requests::RoutinesListPayload::default();
            let result = client
                .call::<_, Vec<Routine>>("routines.list", &payload)
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(list) => {
                        view.state.phase4.routines = list;
                        view.state.phase4.routines.sort_by(|a, b| a.name.cmp(&b.name));
                        view.state.phase4.routines_error = None;
                    }
                    Err(error) => {
                        view.state.phase4.routines_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub fn load_memory(&mut self, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let payload = crate::protocol::board_requests::MemoryProposalsListPayload {
                persona_id: None,
                status: Some(crate::protocol::memory::MemoryProposalStatus::Pending),
            };
            let result = client
                .call::<_, Vec<crate::protocol::memory::MemoryProposal>>(
                    "memory.proposals.list",
                    &payload,
                )
                .await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(list) => {
                        view.state.phase4.memory_proposals = list;
                        view.state.phase4.memory_error = None;
                    }
                    Err(error) => {
                        view.state.phase4.memory_error = Some(error.to_string());
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }
}
