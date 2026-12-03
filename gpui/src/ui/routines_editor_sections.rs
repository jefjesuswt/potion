//! Secciones del editor de rutinas que cambian según lo elegido: Schedule, Access, y Missed runs y Result.

use crate::i18n::tr;
use crate::protocol::routine::{RoutineDraft, RoutineMissedRuns, RoutineNotify, RoutineSchedule};
use crate::theme::{PotionColors, FONT_MONO};
use crate::ui::kit::{field, segment, SegmentLook};
use crate::ui::routine_text::{cron_of, describe_schedule, weekday_name};
use crate::ui::routines::{AccessFlag, RoutineDraftEdit, RoutinesHost};
use crate::ui::routines_editor::{editor_section, ScheduleKind};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::component::switch::Switch;
use gpui_kit::{div, px, AnyElement, Context, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

pub(crate) fn schedule_section<V: RoutinesHost>(host: &V, draft: &RoutineDraft, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let inputs = host.routine_inputs();
    let current = ScheduleKind::of(&draft.schedule);
    let kinds = div().flex().flex_wrap().gap(px(6.0)).children(ScheduleKind::ALL.map(|k| {
        segment(k.tag(), k.label(), k == current, SegmentLook::Outline, None)
            .on_click(cx.listener(move |v, _, w, cx| v.on_edit_routine_draft(RoutineDraftEdit::ScheduleKind(k), w, cx)))
    }));
    let time = || {
        div()
            .flex()
            .gap(px(8.0))
            .child(div().w(px(90.0)).child(field("Hour", Input::new(&inputs.routine_hour))))
            .child(div().w(px(90.0)).child(field("Minute", Input::new(&inputs.routine_minute))))
            .into_any_element()
    };
    let detail: AnyElement = match &draft.schedule {
        RoutineSchedule::Daily { .. } => time(),
        RoutineSchedule::Weekly { day_of_week, .. } => {
            let day = *day_of_week;
            div()
                .flex()
                .flex_col()
                .gap(px(8.0))
                .child(div().flex().gap(px(6.0)).children((0..7u8).map(|d| {
                    segment(SharedString::from(format!("routine_weekday_{d}")), weekday_name(d), d == day, SegmentLook::Outline, None)
                        .on_click(cx.listener(move |v, _, w, cx| v.on_edit_routine_draft(RoutineDraftEdit::Weekday(d), w, cx)))
                })))
                .child(time())
                .into_any_element()
        }
        RoutineSchedule::Interval { .. } => div().w(px(160.0)).child(field("Every N minutes", Input::new(&inputs.routine_every))).into_any_element(),
        RoutineSchedule::Cron { .. } => div()
            .flex()
            .flex_col()
            .gap(px(4.0))
            .child(field("Cron expression (minute hour day month weekday)", Input::new(&inputs.routine_cron)))
            .child(Label::new(tr("The hub checks it when you save.")).text_color(c.muted))
            .into_any_element(),
        RoutineSchedule::Once { .. } => field("Date and time (YYYY-MM-DD HH:MM)", Input::new(&inputs.routine_once)).into_any_element(),
    };
    let preview = div()
        .id("routine_schedule_preview")
        .flex()
        .flex_col()
        .p(px(10.0))
        .rounded(px(8.0))
        .bg(c.surface3)
        .child(Label::new(describe_schedule(&draft.schedule)).text_color(c.fg))
        .children(cron_of(&draft.schedule).map(|cron| Label::new(cron).font_family(FONT_MONO).text_color(c.muted)));
    editor_section("routine_schedule_editor", "Schedule", c)
        .child(kinds)
        .child(detail)
        .child(preview.test_support())
        .child(field("Time zone (empty = the hub's)", Input::new(&inputs.routine_timezone)))
        .test_support()
        .into_any_element()
}

pub(crate) fn access_section<V: RoutinesHost>(host: &V, draft: &RoutineDraft, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let inputs = host.routine_inputs();
    let toggle = |id: &'static str, label: &'static str, flag: AccessFlag, on: bool, cx: &mut Context<V>| {
        let weak = cx.entity().downgrade();
        Switch::new(id).checked(on).label(tr(label)).on_change(move |checked, window, cx| {
            let _ = weak.update(cx, |v, cx| v.on_edit_routine_draft(RoutineDraftEdit::Access(flag, *checked), window, cx));
        })
    };
    let commands = div().flex().flex_wrap().gap(px(6.0)).children(draft.access.commands.iter().enumerate().map(|(i, cmd)| {
        div()
            .flex()
            .items_center()
            .gap(px(4.0))
            .pl(px(8.0))
            .rounded(px(6.0))
            .bg(c.surface3)
            .child(Label::new(cmd.clone()).font_family(FONT_MONO).text_color(c.fg))
            .child(
                Button::new(SharedString::from(format!("routine_command_remove_{i}")))
                    .ghost()
                    .label("×")
                    .on_click(cx.listener(move |v, _, w, cx| v.on_edit_routine_draft(RoutineDraftEdit::RemoveCommand(i), w, cx))),
            )
    }));
    editor_section("routine_access_editor", "Access", c)
        .child(Label::new(tr("A routine runs with nobody watching. It can always read; anything else it isn't allowed here is refused, and it says so in its summary.")).text_color(c.muted))
        .child(toggle("routine_access_edits", "Edit files", AccessFlag::Edits, draft.access.edits, cx))
        .child(toggle("routine_access_web", "Use the web", AccessFlag::Web, draft.access.web, cx))
        .child(Label::new(tr("Commands it can run")).text_color(c.fg))
        .child(commands)
        .child(
            div()
                .flex()
                .items_end()
                .gap(px(8.0))
                .child(div().flex_1().child(Input::new(&inputs.routine_command)))
                .child(Button::new("routine_command_add").label(tr("Add")).on_click(cx.listener(|v, _, w, cx| v.on_edit_routine_draft(RoutineDraftEdit::AddCommand, w, cx)))),
        )
        .test_support()
        .into_any_element()
}

pub(crate) fn delivery_section<V: RoutinesHost>(draft: &RoutineDraft, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let missed = div().flex().gap(px(6.0)).children([(RoutineMissedRuns::RunOnce, "Run once on wake"), (RoutineMissedRuns::Skip, "Skip")].map(|(m, label)| {
        segment(SharedString::from(format!("routine_missed_{m:?}")), tr(label), draft.missed_runs == m, SegmentLook::Outline, None)
            .on_click(cx.listener(move |v, _, w, cx| v.on_edit_routine_draft(RoutineDraftEdit::Missed(m), w, cx)))
    }));
    let notify = div().flex().gap(px(6.0)).children(
        [(RoutineNotify::OnFailure, "On failure"), (RoutineNotify::Always, "Always"), (RoutineNotify::Never, "Never")].map(|(n, label)| {
            segment(SharedString::from(format!("routine_notify_{n:?}")), tr(label), draft.notify == n, SegmentLook::Outline, None)
                .on_click(cx.listener(move |v, _, w, cx| v.on_edit_routine_draft(RoutineDraftEdit::Notify(n), w, cx)))
        }),
    );
    editor_section("routine_delivery_editor", "Missed runs and result", c)
        .child(Label::new(tr("If the hub was off when it was due")).text_color(c.fg))
        .child(missed)
        .child(Label::new(tr("Notify me when it finishes")).text_color(c.fg))
        .child(notify)
        .test_support()
        .into_any_element()
}
