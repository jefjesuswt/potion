//! Tarjeta de una rutina (docs/features/rutinas.md): quién, cuándo, qué dispara, qué hace, qué puede tocar y cómo le fue.

use crate::i18n::tr;
use crate::protocol::persona::PersonaSummary;
use crate::protocol::routine::{Routine, RoutineRunStatus};
use crate::theme::{theme_colors, PotionColors, FONT_MONO};
use crate::ui::icons::icon;
use crate::ui::kit::{card, pill, PillSize, Tone};
use crate::ui::mascot::{animated_mascot_for, MascotState};
use crate::ui::routine_text::{
    card_state, card_state_label, cron_of, describe_schedule, last_run_line, missed_label, notify_label, run_status_label,
    CardState,
};
use crate::ui::routine_time::next_run_label;
use crate::ui::routines::RoutinesHost;
use crate::ui::sessions::loose::short_folder;
use gpui_kit::base::TestSupportExt;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::component::switch::Switch;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, StatefulInteractiveElement, Styled,
};

pub fn routine_card<V: RoutinesHost>(
    r: &Routine,
    persona: Option<&PersonaSummary>,
    dark: bool,
    now: i64,
    cx: &mut Context<V>,
) -> AnyElement {
    let c = theme_colors(dark);
    let state = card_state(r, now);
    let tag = |name: &str| SharedString::from(format!("{name}_{}", r.id));
    let mascot_state = if state == Some(CardState::Running) { MascotState::Working(crate::state::session_activity::WorkKind::Running) } else { MascotState::Idle };
    let who = [
        persona.map_or(r.persona_id.clone(), |p| p.name.clone()),
        persona.map(|p| crate::ui::sidebar_state::role_label(&p.role)).unwrap_or_default(),
        r.project_dir.as_deref().map_or_else(|| tr("No environment").to_string(), |d| short_folder(d).to_string()),
    ]
    .into_iter()
    .filter(|s| !s.is_empty())
    .collect::<Vec<_>>()
    .join(" · ");

    let weak = cx.entity().downgrade();
    let toggle_id = r.id.clone();
    let header = div()
        .flex()
        .items_center()
        .gap(px(12.0))
        .child(animated_mascot_for(format!("routine:{}", r.id), persona, 36.0, dark, mascot_state))
        .child(
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .child(Label::new(r.name.clone()).font_weight(FontWeight::MEDIUM).text_color(c.fg))
                .child(Label::new(who).text_color(c.muted)),
        )
        .children(state.map(|s| pill(card_state_label(s), state_tone(s), PillSize::Small, c)))
        .child(
            Switch::new(tag("routine_toggle")).checked(r.enabled).on_change(move |checked, _, cx| {
                let _ = weak.update(cx, |v, cx| v.on_toggle_routine(toggle_id.clone(), *checked, cx));
            }),
        );

    let next = match (r.enabled, r.timezone.is_some()) {
        (false, _) => tr("No next run").to_string(),
        (true, false) => next_run_label(r.next_run_at, now),
        (true, true) => format!("{} · {}", next_run_label(r.next_run_at, now), tr("your time")),
    };
    let cron_line = [cron_of(&r.schedule), r.timezone.clone()].into_iter().flatten().collect::<Vec<_>>().join(" · ");
    let schedule = block(
        "clock",
        tr("Schedule"),
        vec![
            Label::new(describe_schedule(&r.schedule)).text_color(c.fg).into_any_element(),
            (!cron_line.is_empty()).then(|| mono(cron_line, c)).unwrap_or_else(|| div().into_any_element()),
            Label::new(next).text_color(if state == Some(CardState::Overdue) { c.warn } else { c.info }).into_any_element(),
        ],
        c,
    )
    .id(tag("routine_schedule"))
    .flex_1()
    .test_support();
    let trigger = block(
        "refresh",
        tr("Trigger"),
        vec![
            Label::new(tr("On schedule, or by hand")).text_color(c.fg).into_any_element(),
            Label::new(missed_label(r.missed_runs)).text_color(c.muted).into_any_element(),
            Label::new(notify_label(r.notify)).text_color(c.muted).into_any_element(),
        ],
        c,
    )
    .id(tag("routine_trigger"))
    .flex_1()
    .test_support();

    let mut chips: Vec<AnyElement> = r.access.commands.iter().map(|cmd| chip_mono(cmd, c)).collect();
    chips.push(access_tag(tr("Read files"), Tone::Neutral, c));
    chips.push(if r.access.edits { access_tag(tr("Edits files"), Tone::Warn, c) } else { access_tag(tr("No edits"), Tone::Neutral, c) });
    if r.access.web {
        chips.push(access_tag(tr("Web"), Tone::Info, c));
    }

    card(c.surface2, 12.0, 16.0, true, c)
        .id(tag("routine_item"))
        .flex_1()
        .gap(px(14.0))
        .when(!r.enabled, |d| d.opacity(0.7))
        .child(header)
        .child(div().flex().gap(px(10.0)).child(schedule).child(trigger))
        .child(
            section("file", tr("Does"), c).id(tag("routine_prompt")).child(
                div().line_clamp(3).text_color(c.fg).child(r.prompt.trim().to_string()),
            ).test_support(),
        )
        .child(
            section("terminal", tr("Can run without asking"), c)
                .id(tag("routine_access"))
                .child(div().flex().flex_wrap().gap(px(6.0)).children(chips))
                .test_support(),
        )
        .child(footer(r, now, c, cx))
        .test_support()
        .into_any_element()
}

fn footer<V: RoutinesHost>(r: &Routine, now: i64, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    let (run_id, edit_id, runs_id) = (r.id.clone(), r.id.clone(), r.id.clone());
    let bars = div().id(SharedString::from(format!("routine_recent_{}", r.id))).flex().gap(px(3.0)).children(
        (0..10).rev().map(|i| {
            let s = r.recent.get(i).copied();
            let color = match s {
                Some(RoutineRunStatus::Success) => c.ok,
                Some(RoutineRunStatus::Error) => c.err,
                Some(RoutineRunStatus::Running) => c.info,
                Some(_) => c.muted,
                None => c.border,
            };
            div().w(px(7.0)).h(px(16.0)).rounded(px(2.0)).bg(color)
        }),
    );
    let tip = r.recent.first().map(|s| run_status_label(*s)).unwrap_or_default();
    let status = div()
        .flex()
        .items_center()
        .gap(px(10.0))
        .child(bars.aria_value(tip).test_support())
        .child(div().flex_1().min_w_0().truncate().text_color(c.muted).child(last_run_line(r, now)));
    let buttons = div()
        .flex()
        .justify_end()
        .gap(px(6.0))
        .child(
            Button::new(SharedString::from(format!("routine_run_{run_id}")))
                .label(tr("Run now"))
                .on_click(cx.listener(move |v, _, _, cx| v.on_run_routine(run_id.clone(), cx))),
        )
        .child(
            Button::new(SharedString::from(format!("routine_edit_{edit_id}")))
                .ghost()
                .label(tr("Edit"))
                .on_click(cx.listener(move |v, _, w, cx| v.on_edit_routine(edit_id.clone(), w, cx))),
        )
        .child(
            Button::new(SharedString::from(format!("routine_runs_{runs_id}")))
                .ghost()
                .label(tr("History"))
                .on_click(cx.listener(move |v, _, _, cx| v.on_toggle_routine_runs(runs_id.clone(), cx))),
        );
    div()
        .id(SharedString::from(format!("routine_footer_{}", r.id)))
        .mt_auto()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .pt(px(12.0))
        .border_t_1()
        .border_color(c.border)
        .child(status)
        .child(buttons)
        .test_support()
}

fn state_tone(s: CardState) -> Tone {
    match s {
        CardState::Running => Tone::Info,
        CardState::Paused | CardState::Done => Tone::Neutral,
        CardState::Overdue => Tone::Warn,
        CardState::Failing => Tone::Err,
    }
}

/// Título de sección: icono y etiqueta apagada.
fn section(glyph: &'static str, title: &str, c: PotionColors) -> gpui_kit::Div {
    div().flex().flex_col().gap(px(6.0)).child(
        div().flex().items_center().gap(px(6.0)).child(icon(glyph, 14.0, c.muted)).child(Label::new(title.to_string()).text_color(c.muted)),
    )
}

/// Bloque en `surface3` con su título y líneas (Schedule, Trigger).
fn block(glyph: &'static str, title: &str, lines: Vec<AnyElement>, c: PotionColors) -> gpui_kit::Div {
    section(glyph, title, c).p(px(10.0)).rounded(px(8.0)).bg(c.surface3).gap(px(4.0)).children(lines)
}

fn mono(text: String, c: PotionColors) -> AnyElement {
    Label::new(text).font_family(FONT_MONO).text_color(c.muted).into_any_element()
}

fn access_tag(text: &str, tone: Tone, c: PotionColors) -> AnyElement {
    pill(text.to_string(), tone, PillSize::Small, c).into_any_element()
}

fn chip_mono(cmd: &str, c: PotionColors) -> AnyElement {
    div().px(px(8.0)).py(px(2.0)).rounded(px(6.0)).bg(c.surface3).child(Label::new(cmd.to_string()).font_family(FONT_MONO).text_color(c.fg)).into_any_element()
}
