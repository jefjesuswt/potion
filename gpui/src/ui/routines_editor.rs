//! Editor de una rutina, por secciones: Basics, Schedule, What it does, Access, y Missed runs y Result.

use crate::i18n::tr;
use crate::protocol::routine::RoutineSchedule;
use crate::state::app_state::AppState;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::kit::{field, page, page_column, page_header, page_scroll, segment, SegmentLook, FORM_WIDTH};
use crate::ui::mascot::persona_mascot;
use crate::ui::routines::RoutinesHost;
use crate::ui::routines_editor_sections::{access_section, delivery_section, schedule_section};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, Textarea};
use gpui_kit::component::label::Label;
use gpui_kit::component::switch::Switch;
use gpui_kit::{div, px, AnyElement, Context, InteractiveElement, IntoElement, ParentElement, SharedString, Stateful, Styled, Div};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ScheduleKind {
    Daily,
    Weekly,
    Interval,
    Cron,
    Once,
}

impl ScheduleKind {
    pub const ALL: [ScheduleKind; 5] = [Self::Daily, Self::Weekly, Self::Interval, Self::Cron, Self::Once];

    pub fn of(s: &RoutineSchedule) -> Self {
        match s {
            RoutineSchedule::Daily { .. } => Self::Daily,
            RoutineSchedule::Weekly { .. } => Self::Weekly,
            RoutineSchedule::Interval { .. } => Self::Interval,
            RoutineSchedule::Cron { .. } => Self::Cron,
            RoutineSchedule::Once { .. } => Self::Once,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Daily => tr("Daily"),
            Self::Weekly => tr("Weekly"),
            Self::Interval => tr("Interval"),
            Self::Cron => tr("Cron"),
            Self::Once => tr("Once"),
        }
    }

    pub fn tag(self) -> &'static str {
        match self {
            Self::Daily => "routine_kind_daily",
            Self::Weekly => "routine_kind_weekly",
            Self::Interval => "routine_kind_interval",
            Self::Cron => "routine_kind_cron",
            Self::Once => "routine_kind_once",
        }
    }
}

/// Una sección del editor: título y contenido, en una tarjeta.
pub(crate) fn editor_section(id: &'static str, title: &'static str, c: PotionColors) -> Stateful<Div> {
    div()
        .id(id)
        .flex()
        .flex_col()
        .gap(px(10.0))
        .p(px(16.0))
        .rounded(px(12.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .child(Label::new(tr(title)).text_color(c.muted))
}

pub fn routine_editor<V: RoutinesHost>(host: &V, state: &AppState, cx: &mut Context<V>) -> AnyElement {
    let Some(draft) = state.phase4.editing_routine.as_ref() else {
        return div().into_any_element();
    };
    let c = theme_colors(state.dark_mode);
    let inputs = host.routine_inputs();
    let weak = cx.entity().downgrade();

    let personas = div().flex().flex_wrap().gap(px(6.0)).children(state.personas.iter().map(|p| {
        let pid = p.id.clone();
        segment(
            SharedString::from(format!("routine_persona_{}", p.id)),
            p.name.clone(),
            draft.persona_id == p.id,
            SegmentLook::Outline,
            Some(persona_mascot(p, 18.0, state.dark_mode, None).into_any_element()),
        )
        .on_click(cx.listener(move |v, _, _, cx| v.on_set_routine_persona(pid.clone(), cx)))
    }));

    let basics = editor_section("routine_basics", "Basics", c)
        .child(field("Name", Input::new(&inputs.routine_name)))
        .child(div().flex().flex_col().gap(px(6.0)).child(Label::new(tr("Persona")).text_color(c.fg)).child(personas))
        .child(field("Project folder (empty = no environment)", Input::new(&inputs.routine_project)));
    let does = editor_section("routine_does", "What it does", c).child(Textarea::new(&inputs.routine_prompt));

    // Fija bajo el scroll, como en el editor de personas: Save siempre a la vista.
    let footer = div()
        .flex_none()
        .flex()
        .justify_center()
        .px(px(24.0))
        .py(px(12.0))
        .border_t_1()
        .border_color(c.border);
    let actions = page_column(FORM_WIDTH)
        .flex_row()
        .items_center()
        .gap(px(8.0))
        .child(
            Switch::new("routine_editor_enabled").checked(draft.enabled).label(tr("Enabled")).on_change(move |checked, _, cx| {
                let _ = weak.update(cx, |v, cx| v.on_toggle_routine_editor_enabled(*checked, cx));
            }),
        )
        .child(div().flex_1())
        .children(draft.id.clone().map(|id| {
            Button::new("routine_delete").danger().label(tr("Delete")).on_click(cx.listener(move |v, _, _, cx| v.on_delete_routine(id.clone(), cx)))
        }))
        .child(Button::new("routine_editor_cancel").ghost().label(tr("Cancel")).on_click(cx.listener(|v, _, _, cx| v.on_close_routine_editor(cx))))
        .child(Button::new("routine_save").primary().label(tr("Save")).on_click(cx.listener(|v, _, w, cx| v.on_save_routine(w, cx))));
    let footer = footer.child(actions);

    let title = if draft.id.is_some() { tr("Edit routine") } else { tr("New routine") };
    let column = page_column(FORM_WIDTH)
        .flex_none()
        .px(px(24.0))
        .py(px(24.0))
        .gap(px(14.0))
        .children(state.phase4.routines_error.as_ref().map(|e| Label::new(e.clone()).id("routines_error").text_color(c.err)))
        .child(basics.test_support())
        .child(schedule_section(host, draft, c, cx))
        .child(does.test_support())
        .child(access_section(host, draft, c, cx))
        .child(delivery_section(draft, c, cx));

    page(c)
        .child(div().id("routine_editor").size_full().flex().flex_col().child(page_header(title, None, c)).child(page_scroll("routine_editor_scroll").items_center().child(column).test_support()).child(footer).test_support())
        .into_any_element()
}
