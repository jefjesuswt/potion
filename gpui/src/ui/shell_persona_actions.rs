//! The shell's page routes (Personas, Routines, Permissions) and its side of the Personas entity.
use crate::ui::personas::PersonasHost;
use crate::ui::personas_view::PersonaEvent;
use crate::ui::shell::ShellView;
use gpui_kit::{Context, IntoElement, Window};

impl ShellView {
    pub fn render_page_route(&mut self, cx: &mut Context<Self>) -> gpui_kit::AnyElement {
        match self.state.nav.route().clone() {
            crate::state::app_state::AppRoute::Personas => {
                self.show_personas(cx)
            }
            crate::state::app_state::AppRoute::Routines => {
                self.show_routines(cx)
            }
            crate::state::app_state::AppRoute::Permissions => {
                crate::ui::permissions::render_permissions_area::<Self>(&self.state, cx).into_any_element()
            }
            _ => gpui_kit::div().into_any_element(),
        }
    }

    /// The Personas entity with the persona list, the models and the theme.
    fn show_personas(&mut self, cx: &mut Context<Self>) -> gpui_kit::AnyElement {
        let (personas, models, dark) = (self.state.personas.clone(), self.state.models.clone(), self.state.dark_mode);
        self.personas.update(cx, |p, _| p.set_context(personas, models, dark));
        self.personas.clone().into_any_element()
    }

    /// Opens a persona in the editor (from the sidebar or Settings).
    pub(crate) fn edit_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.personas.update(cx, |p, cx| p.on_edit_persona(persona_id, cx));
        cx.notify();
    }

    /// Starts a new persona in the editor.
    pub(crate) fn new_persona(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let (models, personas, dark) = (self.state.models.clone(), self.state.personas.clone(), self.state.dark_mode);
        self.personas.update(cx, |p, cx| {
            p.set_context(personas, models, dark);
            p.on_new_persona(window, cx);
        });
        cx.notify();
    }

    /// What the Personas page tells the rest of the app.
    pub(crate) fn on_persona_event(&mut self, event: &PersonaEvent, cx: &mut Context<Self>) {
        match event {
            PersonaEvent::Saved { summary, profile } => {
                self.settings.update(cx, |s, _| s.cache_profile(profile.clone()));
                let personas = std::rc::Rc::make_mut(&mut self.state.personas);
                personas.retain(|p| p.id != summary.id);
                personas.push(summary.clone());
            }
        }
        cx.notify();
    }
}
