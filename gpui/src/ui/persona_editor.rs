//! Persona editor after Compose `PersonaForm`: big mascot, centred name, shape or colour, then chips for
//! role, runtime, model, effort and permissions, and the text fields. Save sits at the bottom.
use crate::i18n::tr;
use crate::protocol::models::PermissionMode;
use crate::protocol::persona::{PersonaProfile, AGY, CLAUDE, OPENCODE};
use crate::state::app_state::AppState;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::chat::model_labels::{effort_label, mode_label, model_label};
use crate::ui::icons::icon;
use crate::ui::mascot::{hat_for_role, mascot_fill, mascot_look, palette, shapes, MascotLook, MascotState, Outfit};
use crate::ui::persona_change::{PersonaChange, ROLES};
use crate::ui::personas::PersonasHost;
use crate::ui::personas_evals::eval_section;
use crate::ui::sidebar_state::role_label;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, Textarea};
use gpui_kit::component::label::Label;
use gpui_kit::component::switch::Switch;
use gpui_kit::component::Sizable;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AnyElement, Context, ElementId, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled,
};

const RUNTIMES: [(&str, &str); 3] = [(CLAUDE, "Claude"), (OPENCODE, "OpenCode"), (AGY, "agy")];
const MODES: [PermissionMode; 4] = [PermissionMode::Default, PermissionMode::AcceptEdits, PermissionMode::Plan, PermissionMode::Auto];

fn look_of(p: &PersonaProfile) -> MascotLook {
    MascotLook {
        shape: p.shape.clone().unwrap_or_else(|| "circle".into()),
        color: p.color.clone().unwrap_or_else(|| "ember".into()),
        primary: p.role == "coordinador",
        outfit: Outfit { hat: hat_for_role(&p.role), ..Outfit::default() },
    }
}

/// Segmented chip (Compose `SegmentChip`): filled when chosen.
fn chip<V: PersonasHost>(id: impl Into<ElementId>, label: impl Into<SharedString>, on: bool, change: PersonaChange, cx: &mut Context<V>) -> Button {
    let b = Button::new(id).label(label).rounded(px(999.0)).small();
    let b = if on { b.primary() } else { b.ghost() };
    b.on_click(cx.listener(move |v, _, _, cx| v.on_change_persona(change.clone(), cx)))
}

fn group(label: &'static str, chips: Vec<Button>) -> impl IntoElement {
    div().flex().flex_col().gap(px(8.0)).child(Label::new(tr(label)).text_sm().font_weight(FontWeight::MEDIUM)).child(div().flex().flex_wrap().gap(px(6.0)).children(chips))
}

fn labeled(label: &'static str, control: impl IntoElement) -> impl IntoElement {
    div().flex().flex_col().gap(px(8.0)).child(Label::new(tr(label)).text_sm().font_weight(FontWeight::MEDIUM)).child(control)
}

/// Shape or colour swatch with a ring when chosen.
fn ring<V: PersonasHost>(id: SharedString, on: bool, change: PersonaChange, content: impl IntoElement, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    div()
        .id(id)
        .size(px(44.0))
        .rounded_full()
        .border_2()
        .border_color(if on { c.fg.opacity(0.5) } else { c.surface })
        .cursor_pointer()
        .flex()
        .items_center()
        .justify_center()
        .on_click(cx.listener(move |v, _, _, cx| v.on_change_persona(change.clone(), cx)))
        .child(content)
}

pub fn persona_editor<V: PersonasHost>(host: &V, p: &PersonaProfile, state: &AppState, cx: &mut Context<V>) -> AnyElement {
    let dark = state.dark_mode;
    let c = theme_colors(dark);
    let ui = &state.phase4;
    let creating = ui.creating_persona;
    let inputs = host.persona_inputs();
    let look = look_of(p);
    let runtime_models: Vec<_> = state.models.iter().filter(|m| m.runtime == p.runtime).collect();

    let swatches: Vec<AnyElement> = if ui.persona_color_tab {
        palette().iter().map(|col| {
            ring(format!("persona_color_{}", col.id).into(), col.id == look.color, PersonaChange::Color(col.id.into()),
                div().size(px(30.0)).rounded_full().bg(mascot_fill(Some(col.id), dark)), c, cx).into_any_element()
        }).collect()
    } else {
        shapes().iter().map(|s| {
            let small = MascotLook { shape: s.id.into(), ..look.clone() };
            ring(format!("persona_shape_{}", s.id).into(), s.id == look.shape, PersonaChange::Shape(s.id.into()),
                mascot_look(&small, 34.0, dark, MascotState::Idle), c, cx).into_any_element()
        }).collect()
    };

    let model_button = div()
        .id("persona_model_btn")
        .w_full()
        .px(px(14.0))
        .py(px(12.0))
        .rounded(px(14.0))
        .bg(c.surface2)
        .cursor_pointer()
        .flex()
        .items_center()
        .on_click(cx.listener(|v, _, _, cx| v.on_change_persona(PersonaChange::ToggleModelList, cx)))
        .child(div().flex_1().text_sm().child(model_label(&p.model, &state.models)))
        .child(icon(if ui.persona_models_open { "chevron-up" } else { "chevron-down" }, 16.0, c.muted));
    let model_list = ui.persona_models_open.then(|| {
        let rows: Vec<AnyElement> = if runtime_models.is_empty() {
            vec![div().px(px(12.0)).py(px(8.0)).text_sm().text_color(c.muted).child(tr("The hub hasn't listed models for this runtime")).into_any_element()]
        } else {
            runtime_models.iter().enumerate().map(|(ix, m)| {
                let value = m.value.clone();
                div()
                    .id(("persona_model_option", ix))
                    .px(px(12.0))
                    .py(px(8.0))
                    .rounded(px(10.0))
                    .cursor_pointer()
                    .when(m.value == p.model, |d| d.bg(c.surface3))
                    .hover(move |d| d.bg(c.surface3))
                    .on_click(cx.listener(move |v, _, _, cx| v.on_change_persona(PersonaChange::Model(value.clone()), cx)))
                    .child(div().text_sm().child(m.display_name.clone()))
                    .child(div().text_xs().text_color(c.muted).child(m.value.clone()))
                    .into_any_element()
            }).collect()
        };
        div().id("persona_model_list").max_h(px(280.0)).overflow_y_scroll().p(px(6.0)).rounded(px(14.0)).bg(c.surface2).border_1().border_color(c.border).children(rows)
    });

    let efforts = runtime_models.iter().find(|m| m.value == p.model).map(|m| m.efforts.clone()).filter(|e| !e.is_empty());
    let weak = cx.entity().downgrade();

    let body = div()
        .w_full()
        .max_w(px(560.0))
        .px(px(20.0))
        .pt(px(8.0))
        .pb(px(16.0))
        .flex()
        .flex_col()
        .gap(px(18.0))
        .child(div().h(px(152.0)).flex().items_center().justify_center().child(mascot_look(&look, 128.0, dark, MascotState::Idle)))
        .child(Input::new(&inputs.persona_name).large())
        .child(div().flex().justify_center().gap(px(6.0))
            .child(chip("persona_tab_shape", tr("Shape"), !ui.persona_color_tab, PersonaChange::ColorTab(false), cx))
            .child(chip("persona_tab_color", tr("Color"), ui.persona_color_tab, PersonaChange::ColorTab(true), cx)))
        .child(div().flex().flex_wrap().justify_center().gap(px(8.0)).children(swatches))
        .child(group("Role", ROLES.iter().map(|r| chip(SharedString::from(format!("persona_role_{r}")), role_label(r), p.role == *r, PersonaChange::Role((*r).into()), cx)).collect()))
        .child(group("Runtime", RUNTIMES.iter().map(|(id, label)| chip(SharedString::from(format!("persona_runtime_{id}")), *label, p.runtime == *id, PersonaChange::Runtime((*id).into()), cx)).collect()))
        .child(labeled("Model", div().flex().flex_col().gap(px(6.0)).child(model_button).children(model_list)))
        .children(efforts.map(|list| {
            let mut chips = vec![chip("persona_effort_default", tr("Model's default"), p.effort.is_none(), PersonaChange::Effort(None), cx)];
            chips.extend(list.into_iter().enumerate().map(|(ix, e)| chip(("persona_effort", ix), effort_label(Some(e)), p.effort == Some(e), PersonaChange::Effort(Some(e)), cx)));
            group("Effort", chips)
        }))
        .child(group("Permissions", MODES.iter().enumerate().map(|(ix, m)| chip(("persona_mode", ix), mode_label(*m), p.permission_mode == *m, PersonaChange::Mode(*m), cx)).collect()))
        .when(p.runtime == OPENCODE, |d| d.child(labeled("OpenCode agent", Input::new(&inputs.persona_agent))))
        .child(labeled("Max turns per session", Input::new(&inputs.persona_max_turns)))
        .child(labeled("Allowed tools", Textarea::new(&inputs.persona_allow)))
        .child(labeled("Denied tools", Textarea::new(&inputs.persona_deny)))
        .child(labeled("Personality (soul.md)", Textarea::new(&inputs.persona_soul)))
        .child(labeled("Memory (MEMORY.md)", Textarea::new(&inputs.persona_memory)))
        .child(div().flex().items_center().gap(px(8.0))
            .child(Switch::new("persona_reflect_toggle").checked(p.reflect).on_change(move |checked, _, cx| {
                let _ = weak.update(cx, |view, cx| view.on_toggle_persona_reflect(*checked, cx));
            }))
            .child(Label::new(tr("Learn from closed sessions")).text_sm()))
        .when(!creating, |d| d.child(eval_section(state)));

    div()
        .flex_1()
        .min_w_0()
        .h_full()
        .flex()
        .flex_col()
        .child(div().flex().items_center().px(px(20.0)).pt(px(12.0)).pb(px(8.0))
            .child(div().flex_1().text_lg().font_weight(FontWeight::MEDIUM).child(if creating { tr("New persona").to_string() } else { format!("{} {}", tr("Edit"), p.name) }))
            .child(div().id("persona_close").size(px(32.0)).rounded_full().cursor_pointer().flex().items_center().justify_center()
                .hover(move |d| d.bg(c.surface2))
                .on_click(cx.listener(|v, _, _, cx| v.on_change_persona(PersonaChange::Close, cx)))
                .child(icon("close", 18.0, c.muted))))
        .child(div().id("persona_editor_scroll").flex_1().min_h_0().overflow_y_scroll().flex().flex_col().items_center().child(body))
        .child(div().px(px(20.0)).py(px(12.0)).border_t_1().border_color(c.border).flex().justify_center().child(
            Button::new("persona_save").primary().rounded(px(999.0)).w_full().max_w(px(520.0))
                .label(if creating { tr("Create") } else { tr("Save") })
                .on_click(cx.listener(|v, _, window, cx| v.on_save_persona(window, cx))),
        ))
        .into_any_element()
}
