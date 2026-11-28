use crate::i18n::tr;
use crate::protocol::routine::RoutineSchedule;
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::kit::field;
use crate::ui::routines::{RoutinesHost, schedule_label};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, Textarea};
use gpui_kit::component::label::Label;
use gpui_kit::component::switch::Switch;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, Styled,
};

pub fn routine_editor<V: RoutinesHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> gpui_kit::AnyElement {
    let Some(draft) = state.phase4.editing_routine.as_ref() else {
        return div().into_any_element();
    };
    let inputs = host.routine_inputs();
    let kind = draft.schedule.clone();
    let enabled = draft.enabled;
    let weak = cx.entity().downgrade();

    let hourly = match &kind {
        RoutineSchedule::Daily { .. } | RoutineSchedule::Weekly { .. } => div()
            .flex()
            .gap(px(8.0))
            .child(field("Hour", Input::new(&inputs.routine_hour)))
            .child(field("Minute", Input::new(&inputs.routine_minute)))
            .into_any_element(),
        RoutineSchedule::Interval { .. } => {
            field("Every N minutes", Input::new(&inputs.routine_every)).into_any_element()
        }
    };

    div()
        .id("routine_editor")
        .border_t_1()
        .border_color(theme_colors(state.dark_mode).border)
        .p(px(14.0))
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(Label::new(tr("Routine")).font_weight(FontWeight::SEMIBOLD))
        .child(field("Name", Input::new(&inputs.routine_name)))
        .child(field("Project", Input::new(&inputs.routine_project)))
        .child(field("Persona", Input::new(&inputs.routine_persona)))
        .child(field("Prompt", Textarea::new(&inputs.routine_prompt)))
        .child(
            div()
                .flex()
                .gap(px(6.0))
                .child(
                    Button::new("routine_kind_daily")
                        .label(tr("daily"))
                        .on_click(cx.listener(|view, _, _, cx| view.on_schedule_daily(cx))),
                )
                .child(
                    Button::new("routine_kind_weekly")
                        .label(tr("weekly"))
                        .on_click(cx.listener(|view, _, _, cx| view.on_schedule_weekly(cx))),
                )
                .child(
                    Button::new("routine_kind_interval")
                        .label(tr("interval"))
                        .on_click(cx.listener(|view, _, _, cx| view.on_schedule_interval(cx))),
                ),
        )
        .child(hourly)
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(
                    Switch::new("routine_editor_enabled")
                        .checked(enabled)
                        .label(tr("Enabled"))
                        .on_change(move |checked, _, cx| {
                            let _ = weak.update(cx, |view, cx| {
                                view.on_toggle_routine_editor_enabled(*checked, cx);
                            });
                        }),
                )
                .child(Label::new(schedule_label(&kind))),
        )
        .child(
            div()
                .flex()
                .gap(px(8.0))
                .child(
                    Button::new("routine_save")
                        .primary()
                        .label(tr("Save"))
                        .on_click(cx.listener(|view, _, window, cx| {
                            view.on_save_routine(window, cx);
                        })),
                )
                .child(
                    Button::new("routine_editor_cancel")
                        .ghost()
                        .label(tr("Close"))
                        .on_click(cx.listener(|view, _, _, cx| view.on_close_routine_editor(cx))),
                ),
        )
        .children(draft.id.as_ref().map(|id| {
            let route = id.clone();
            Button::new("routine_delete")
                .danger()
                .label(tr("Delete"))
                .on_click(cx.listener(move |view, _, _, cx| {
                    view.on_delete_routine(route.clone(), cx);
                }))
        }))
        .into_any_element()
}
