//! The Personas page as its own GPUI entity: the persona editor (profile, look, model, tools, soul,
//! memory) and its evals, with their inputs and handlers, talking to the hub through `PersonaApi`. The
//! shell keeps the persona list (the sidebar shows it): it hands it over with `set_context` and gets each
//! saved persona back as `PersonaEvent::Saved`.
use crate::client::persona_api::PersonaApi;
use crate::protocol::persona::{ModelOption, PersonaProfile, PersonaSummary};
use crate::state::persona_editor_state::PersonaEditorState;
use crate::ui::inputs::PersonaInputs;
use crate::ui::persona_draft::{apply_profile_inputs, fill_persona_inputs, new_persona_draft};
use crate::ui::personas::{render_personas_area, PersonasHost, PersonasPage};
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{Context, EventEmitter, IntoElement, Render, Window};
use std::rc::Rc;

/// What the personas page tells the rest of the app.
#[derive(Debug, Clone)]
pub enum PersonaEvent {
    /// The hub saved this persona (new or changed): update the list and the cached profile.
    Saved { summary: PersonaSummary, profile: PersonaProfile },
}

pub struct PersonasView {
    api: Rc<dyn PersonaApi>,
    pub editor: PersonaEditorState,
    pub inputs: PersonaInputs,
    personas: Rc<Vec<PersonaSummary>>,
    models: Rc<Vec<ModelOption>>,
    dark: bool,
}

impl EventEmitter<PersonaEvent> for PersonasView {}

impl PersonasView {
    pub fn new(api: Rc<dyn PersonaApi>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let inputs = PersonaInputs::new(window, cx);
        Self { api, editor: PersonaEditorState::default(), inputs, personas: Rc::default(), models: Rc::default(), dark: true }
    }

    pub fn set_context(&mut self, personas: Rc<Vec<PersonaSummary>>, models: Rc<Vec<ModelOption>>, dark: bool) {
        self.personas = personas;
        self.models = models;
        self.dark = dark;
    }
}

impl PersonasHost for PersonasView {
    fn persona_inputs(&self) -> &PersonaInputs {
        &self.inputs
    }

    fn on_new_persona(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let profile = new_persona_draft(&self.models);
        fill_persona_inputs(&self.inputs, &profile, window, cx);
        self.editor.creating = true;
        self.editor.clear_evals();
        self.editor.editing = Some(profile);
        cx.notify();
    }

    fn on_edit_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.editor.creating = false;
        self.editor.editing = None;
        self.editor.begin_evals();
        cx.notify();
        let (profile, evals) = (self.api.profile(persona_id.clone()), self.api.evals(persona_id));
        cx.spawn(async move |this, cx| {
            let (profile, evals) = (profile.await, evals.await);
            let _ = this.update_in(cx, |view, window, cx| {
                if let Ok(profile) = profile {
                    fill_persona_inputs(&view.inputs, &profile, window, cx);
                    view.editor.editing = Some(profile);
                }
                match evals {
                    Ok(list) => view.editor.set_evals(list),
                    Err(_) => view.editor.fail_evals("Couldn't load evals.".to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_change_persona(&mut self, change: crate::ui::persona_change::PersonaChange, cx: &mut Context<Self>) {
        crate::ui::persona_change::apply(&mut self.editor, change, &self.models);
        cx.notify();
    }

    fn on_toggle_persona_reflect(&mut self, checked: bool, cx: &mut Context<Self>) {
        if let Some(profile) = self.editor.editing.as_mut() {
            profile.reflect = checked;
        }
        cx.notify();
    }

    fn on_save_persona(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(mut profile) = self.editor.editing.clone() else {
            return;
        };
        let create = self.editor.creating;
        apply_profile_inputs(&mut profile, &self.inputs, cx);
        if profile.id.is_empty() || profile.model.is_empty() {
            return;
        }
        let saved = profile.clone();
        let call = self.api.save(profile, create);
        cx.spawn_in(window, async move |this, cx| {
            let result = call.await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(summary) => {
                        crate::ui::playful::react(crate::ui::playful::Moment::PersonaSaved, Some(summary.id.clone()), cx);
                        view.editor.editing = None;
                        view.editor.creating = false;
                        view.editor.clear_evals();
                        cx.emit(PersonaEvent::Saved { summary, profile: saved });
                    }
                    Err(error) => window.push_notification(Notification::error(error.to_string()), cx),
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl Render for PersonasView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let page = PersonasPage { persona_editor: &self.editor, personas: &self.personas, models: &self.models, dark_mode: self.dark };
        render_personas_area(self, &page, cx).into_any_element()
    }
}
