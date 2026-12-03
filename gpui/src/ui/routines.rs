//! Página de rutinas: la rejilla de tarjetas, el historial abierto y, al editar, el editor en su lugar.

use crate::i18n::tr;
use crate::protocol::routine::{RoutineMissedRuns, RoutineNotify};
use crate::protocol::persona::PersonaSummary;
use crate::state::routines_state::RoutinesState;
use crate::theme::theme_colors;
use crate::ui::kit::{empty_state, page, page_header, page_scroll, pill_button, PillVariant};
use crate::ui::inputs::RoutineInputs;
use crate::ui::routine_card::routine_card;
use crate::ui::routines_editor::{routine_editor, ScheduleKind};
use crate::ui::routines_runs::runs_section;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, Context, InteractiveElement, IntoElement, ParentElement, Styled, Window};

pub use crate::ui::routine_text::{run_status_label, weekday_name};
pub use crate::ui::routine_time::next_run_label;

/// Un cambio del editor en el borrador abierto (lo que no es un campo de texto).
#[derive(Debug, Clone)]
pub enum RoutineDraftEdit {
    ScheduleKind(ScheduleKind),
    Weekday(u8),
    Persona(String),
    Access(AccessFlag, bool),
    /// Añade el comando escrito en su campo.
    AddCommand,
    RemoveCommand(usize),
    Missed(RoutineMissedRuns),
    Notify(RoutineNotify),
}

/// Qué interruptor de acceso se toca en el editor.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccessFlag {
    Edits,
    Web,
}

pub trait RoutinesHost: Sized + 'static {
    fn routine_inputs(&self) -> &RoutineInputs;
    fn on_new_routine(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_edit_routine(&mut self, routine_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_toggle_routine(&mut self, routine_id: String, enabled: bool, cx: &mut Context<Self>);
    fn on_run_routine(&mut self, routine_id: String, cx: &mut Context<Self>);
    fn on_toggle_routine_runs(&mut self, routine_id: String, cx: &mut Context<Self>);
    fn on_save_routine(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_close_routine_editor(&mut self, cx: &mut Context<Self>);
    fn on_delete_routine(&mut self, routine_id: String, cx: &mut Context<Self>);
    /// Every field of the open draft that isn't a text input (schedule kind, weekday, persona, access…).
    fn on_edit_routine_draft(&mut self, edit: RoutineDraftEdit, window: &mut Window, cx: &mut Context<Self>);
}

pub const ROUTINES_EMPTY_TITLE: &str = "Schedule work for your team";

/// Ancho mínimo de una tarjeta: con menos, la rejilla pasa a una columna.
const CARD_MIN_W: f32 = 460.0;

pub fn render_routines_area<V: RoutinesHost>(
    host: &V,
    phase: &RoutinesState,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> gpui_kit::AnyElement {
    let c = theme_colors(dark);
    if phase.editing.is_some() {
        return routine_editor(host, phase, personas, dark, cx);
    }
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);

    let list: gpui_kit::AnyElement = if phase.list.is_empty() {
        empty_state(
            "routines_empty",
            Some(tr(ROUTINES_EMPTY_TITLE)),
            tr("A routine starts a session with a persona on its own: \"every weekday at 9, check outdated dependencies and open a card if a major bump is pending\". Create one with New routine."),
            c,
        )
        .into_any_element()
    } else {
        let cards: Vec<_> = phase
            .list
            .iter()
            .map(|r| {
                let persona = personas.iter().find(|p| p.id == r.persona_id);
                div().flex_1().min_w(px(CARD_MIN_W)).flex().flex_col().child(routine_card(r, persona, dark, now, cx)).into_any_element()
            })
            .collect();
        // Huecos invisibles del mismo ancho: la última fila no estira una tarjeta suelta a todo el ancho.
        let fillers = (0..2).map(|_| div().flex_1().min_w(px(CARD_MIN_W)).h(px(0.0)).into_any_element());
        div().id("routines_list").flex().flex_wrap().gap(px(12.0)).children(cards).children(fillers).into_any_element()
    };

    let runs = phase
        .selected_runs
        .as_ref()
        .and_then(|id| phase.runs.get(id).map(|runs| (id, runs)))
        .map(|(id, runs)| {
            let name = phase.list.iter().find(|r| &r.id == id).map(|r| r.name.as_str()).unwrap_or_default();
            runs_section(id, name, runs, dark, now)
        });

    page(c)
        .child(
            page_header(tr("Routines"), None, c).child(
                pill_button("routine_new", tr("New routine"), PillVariant::Primary)
                    .px(px(16.0))
                    .on_click(cx.listener(|view, _, window, cx| view.on_new_routine(window, cx))),
            ),
        )
        .children(phase.error.as_ref().map(|e| div().px(px(32.0)).child(Label::new(e.clone()).id("routines_error").text_color(c.err))))
        .child(page_scroll("routines_scroll").px(px(32.0)).pb(px(24.0)).gap(px(16.0)).child(list).children(runs))
        .into_any_element()
}
