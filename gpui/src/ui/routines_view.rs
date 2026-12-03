//! The Routines page as its own GPUI entity: it owns the routines, the editor's draft and inputs and the
//! handlers, and talks to the hub through `RoutinesApi`. The shell gives it the personas and the theme
//! (`set_context`) and forwards `routine.changed` / `routine.deleted`.
use crate::client::routines_api::RoutinesApi;
use crate::protocol::persona::PersonaSummary;
use crate::protocol::routine::Routine;
use crate::state::routines_state::RoutinesState;
use crate::ui::inputs::RoutineInputs;
use crate::ui::routines::render_routines_area;
use gpui_kit::{Context, IntoElement, Render, Window};
use std::rc::Rc;

pub struct RoutinesView {
    pub(crate) api: Rc<dyn RoutinesApi>,
    pub state: RoutinesState,
    pub inputs: RoutineInputs,
    /// Who can run a routine (the first one is the default of a new routine).
    pub(crate) personas: Rc<Vec<PersonaSummary>>,
    pub(crate) dark: bool,
}

impl RoutinesView {
    pub fn new(api: Rc<dyn RoutinesApi>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self { api, state: RoutinesState::default(), inputs: RoutineInputs::new(window, cx), personas: Rc::default(), dark: true }
    }

    pub fn set_context(&mut self, personas: Rc<Vec<PersonaSummary>>, dark: bool) {
        self.personas = personas;
        self.dark = dark;
    }

    pub fn load(&mut self, cx: &mut Context<Self>) {
        let call = self.api.list();
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(mut list) => {
                        list.sort_by(|a, b| a.name.cmp(&b.name));
                        view.state.list = list;
                        view.state.error = None;
                    }
                    Err(error) => view.state.error = Some(error.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    /// `routine.changed` from the hub.
    pub fn apply_changed(&mut self, routine: Routine, cx: &mut Context<Self>) {
        self.state.upsert(routine);
        cx.notify();
    }

    /// `routine.deleted` from the hub.
    pub fn apply_deleted(&mut self, routine_id: &str, cx: &mut Context<Self>) {
        self.state.remove(routine_id);
        cx.notify();
    }
}

impl Render for RoutinesView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        render_routines_area(self, &self.state, &self.personas, self.dark, cx)
    }
}
