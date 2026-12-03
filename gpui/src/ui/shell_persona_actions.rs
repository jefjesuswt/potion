use crate::protocol::eval::EvalResult;
use crate::protocol::persona::{PersonaProfile, PersonaSummary};
use crate::protocol::requests::{EvalsListPayload, PersonaIdPayload, PersonaSavePayload};
use crate::ui::persona_draft::{apply_profile_inputs, fill_persona_inputs, new_persona_draft};
use crate::ui::personas::{render_personas_area, PersonasHost};
use crate::ui::routines::render_routines_area;
use crate::ui::shell::ShellView;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, IntoElement, Window};
use std::sync::Arc;

impl PersonasHost for ShellView {
    fn persona_inputs(&self) -> &crate::ui::inputs::PersonaInputs {
        &self.persona_inputs
    }

    fn on_new_persona(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let profile = new_persona_draft(&self.state);
        fill_persona_inputs(&self.persona_inputs, &profile, window, cx);
        self.state.persona_editor.creating = true;
        self.state.persona_editor.clear_evals();
        self.state.persona_editor.editing = Some(profile);
        cx.notify();
    }

    fn on_edit_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.state.persona_editor.creating = false;
        self.state.persona_editor.editing = None;
        self.state.persona_editor.begin_evals();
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
                    fill_persona_inputs(&view.persona_inputs, &profile, window, cx);
                    view.state.persona_editor.editing = Some(profile);
                }
                match evals {
                    Ok(list) => view.state.persona_editor.set_evals(list),
                    Err(_) => view
                        .state
                        .persona_editor
                        .fail_evals("Couldn't load evals.".to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_change_persona(&mut self, change: crate::ui::persona_change::PersonaChange, cx: &mut Context<Self>) {
        crate::ui::persona_change::apply(&mut self.state.persona_editor, change, &self.state.models);
        cx.notify();
    }

    fn on_toggle_persona_reflect(&mut self, checked: bool, cx: &mut Context<Self>) {
        if let Some(profile) = self.state.persona_editor.editing.as_mut() {
            profile.reflect = checked;
        }
        cx.notify();
    }

    fn on_save_persona(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(mut profile) = self.state.persona_editor.editing.clone() else {
            return;
        };
        let create = self.state.persona_editor.creating;
        apply_profile_inputs(&mut profile, &self.persona_inputs, cx);
        if profile.id.is_empty() || profile.model.is_empty() {
            return;
        }
        let saved_profile = profile.clone();
        let client = Arc::clone(&self.client);
        cx.spawn_in(window, async move |this, cx| {
            let payload = PersonaSavePayload { profile, create };
            let result = client
                .call::<_, PersonaSummary>("persona.save", &payload)
                .await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(summary) => {
                        view.state.knowledge.profiles.insert(summary.id.clone(), saved_profile);
                        view.state.personas.retain(|p| p.id != summary.id);
                        view.state.personas.push(summary);
                        view.state.persona_editor.editing = None;
                        view.state.persona_editor.creating = false;
                        view.state.persona_editor.clear_evals();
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
    pub fn render_page_route(&mut self, cx: &mut Context<Self>) -> gpui_kit::AnyElement {
        match self.state.nav.route().clone() {
            crate::state::app_state::AppRoute::Personas => {
                render_personas_area(self, &self.state, cx).into_any_element()
            }
            crate::state::app_state::AppRoute::Routines => {
                render_routines_area(self, &self.state, cx).into_any_element()
            }
            crate::state::app_state::AppRoute::Permissions => {
                crate::ui::permissions::render_permissions_area::<Self>(&self.state, cx).into_any_element()
            }
            _ => gpui_kit::div().into_any_element(),
        }
    }
}
