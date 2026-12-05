//! Persona editor after Compose `PersonaForm`: big mascot, centred name, shape or colour, then chips for
//! role, runtime, model, effort and permissions, and the text fields. Save sits at the bottom.
use crate::i18n::tr;
use crate::protocol::models::PermissionMode;
use crate::protocol::persona::{PersonaProfile, AGY, CLAUDE, OPENCODE};
use crate::theme::{theme_colors, PotionColors};
use crate::ui::chat::model_labels::{effort_label, mode_label, model_label};
use crate::ui::icons::icon;
use crate::ui::kit::{card, icon_button, labeled, list_row, page_column, page_scroll, pill_button, row_text, segment, Density, IconFill, PillVariant, SegmentLook};
use crate::ui::mascot::{hat_for_role, mascot_fill, mascot_look, palette, shapes, MascotLook, MascotState, Outfit};
use crate::state::tool_rules::{self, RuleState};
use crate::ui::inputs::{read_input, write_input};
use crate::ui::persona_change::{PersonaChange, ROLES};
use gpui_kit::base::TestSupportExt;
use crate::ui::personas::{PersonasHost, PersonasPage};
use crate::ui::personas_evals::eval_section;
use crate::ui::sidebar_state::role_label;
use gpui_kit::component::button::Button;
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

/// One option of a segmented choice that applies `change` when picked.
fn choice<V: PersonasHost>(id: impl Into<ElementId>, label: impl Into<SharedString>, on: bool, change: PersonaChange, cx: &mut Context<V>) -> Button {
    segment(id, label, on, SegmentLook::Ghost, None).on_click(cx.listener(move |v, _, _, cx| v.on_change_persona(change.clone(), cx)))
}

/// «Tools»: the usual rules as Allow / Ask / Deny and the persona's own as chips (docs/features/permisos-persona.md).
fn tools_section<V: PersonasHost>(p: &PersonaProfile, inputs: &crate::ui::inputs::PersonaInputs, c: PotionColors, cx: &mut Context<V>) -> impl IntoElement {
    let states = [(RuleState::Allow, "allow", "Allow"), (RuleState::Ask, "ask", "Ask"), (RuleState::Deny, "deny", "Deny")];
    let rows = tool_rules::catalog().iter().map(|rule| {
        let now = tool_rules::state_of(&p.tools, rule);
        div().id(SharedString::from(format!("tool_rule_{}", rule.id))).flex().items_center().gap(px(8.0))
            .child(div().flex_1().min_w_0().child(rule.label().to_string()))
            .children(states.iter().map(|(st, key, label)| {
                choice(SharedString::from(format!("tool_rule_{}_{key}", rule.id)), tr(label), now == *st, PersonaChange::ToolRule(rule.id.clone(), *st), cx)
            }))
            .test_support()
    }).collect::<Vec<_>>();
    let chips = tool_rules::custom(&p.tools).into_iter().enumerate().map(|(ix, (rule, deny))| {
        div().id(SharedString::from(format!("tool_custom_{ix}"))).flex().items_center().gap(px(4.0)).pl(px(10.0)).rounded_full().bg(c.surface2)
            .child(Label::new(SharedString::from(format!("{} {rule}", if deny { "✕" } else { "✓" }))).text_color(if deny { c.err } else { c.fg }))
            .child(icon_button(SharedString::from(format!("tool_custom_remove_{ix}")), "close", 24.0, IconFill::Ghost, false, c)
                .on_click(cx.listener(move |v, _, _, cx| v.on_change_persona(PersonaChange::RemoveToolRule(rule.clone()), cx))))
            .test_support()
    }).collect::<Vec<_>>();
    let add = |id: &'static str, label: &'static str, deny: bool, cx: &mut Context<V>| {
        pill_button(id, tr(label), PillVariant::Ghost).on_click(cx.listener(move |v, _, window, cx| {
            let text = read_input(&v.persona_inputs().persona_tool_rule, cx);
            v.on_change_persona(PersonaChange::AddToolRule(text, deny), cx);
            write_input(&v.persona_inputs().persona_tool_rule, String::new(), window, cx);
        }))
    };
    labeled("Tools", div().flex().flex_col().gap(px(8.0)).children(rows)
        .child(Label::new(tr("Other rules")).text_color(c.muted))
        .child(div().flex().flex_wrap().gap(px(6.0)).children(chips))
        .child(div().flex().items_center().gap(px(6.0))
            .child(div().flex_1().child(Input::new(&inputs.persona_tool_rule).id("tool_custom_input")))
            .child(add("tool_custom_allow", "Allow", false, cx))
            .child(add("tool_custom_deny", "Deny", true, cx))))
}

fn group(label: &'static str, chips: Vec<Button>) -> impl IntoElement {
    labeled(label, div().flex().flex_wrap().gap(px(6.0)).children(chips))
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

pub fn persona_editor<V: PersonasHost>(host: &V, p: &PersonaProfile, state: &PersonasPage, cx: &mut Context<V>) -> AnyElement {
    let dark = state.dark_mode;
    let c = theme_colors(dark);
    let ui = &state.persona_editor;
    let creating = ui.creating;
    let inputs = host.persona_inputs();
    let look = look_of(p);
    let runtime_models: Vec<_> = state.models.iter().filter(|m| m.runtime == p.runtime).collect();

    let swatches: Vec<AnyElement> = if ui.color_tab {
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
        .child(div().flex_1().child(model_label(&p.model, &state.models)))
        .child(icon(if ui.models_open { "chevron-up" } else { "chevron-down" }, 16.0, c.muted));
    let model_list = ui.models_open.then(|| {
        let rows: Vec<AnyElement> = if runtime_models.is_empty() {
            vec![div().px(px(12.0)).py(px(8.0)).text_color(c.muted).child(tr("The hub hasn't listed models for this runtime")).into_any_element()]
        } else {
            runtime_models.iter().enumerate().map(|(ix, m)| {
                let value = m.value.clone();
                list_row(("persona_model_option", ix), Density::Normal, m.value == p.model, true, c)
                    .on_click(cx.listener(move |v, _, _, cx| v.on_change_persona(PersonaChange::Model(value.clone()), cx)))
                    .child(row_text(
                        div().child(m.display_name.clone()),
                        Some(div().text_color(c.muted).child(m.value.clone()).into_any_element()),
                    ))
                    .into_any_element()
            }).collect()
        };
        card(c.surface2, 14.0, 6.0, true, c).id("persona_model_list").max_h(px(280.0)).overflow_y_scroll().children(rows)
    });

    let efforts = runtime_models.iter().find(|m| m.value == p.model).map(|m| m.efforts.clone()).filter(|e| !e.is_empty());
    let weak = cx.entity().downgrade();

    let body = page_column(560.0)
        .px(px(20.0))
        .pt(px(8.0))
        .pb(px(16.0))
        .gap(px(18.0))
        .child(div().h(px(152.0)).flex().items_center().justify_center().child(mascot_look(&look, 128.0, dark, MascotState::Idle)))
        .child(Input::new(&inputs.persona_name).large())
        .child(div().flex().justify_center().gap(px(6.0))
            .child(choice("persona_tab_shape", tr("Shape"), !ui.color_tab, PersonaChange::ColorTab(false), cx))
            .child(choice("persona_tab_color", tr("Color"), ui.color_tab, PersonaChange::ColorTab(true), cx)))
        .child(div().flex().flex_wrap().justify_center().gap(px(8.0)).children(swatches))
        .child(group("Role", ROLES.iter().map(|r| choice(SharedString::from(format!("persona_role_{r}")), role_label(r), p.role == *r, PersonaChange::Role((*r).into()), cx)).collect()))
        .child(group("Runtime", RUNTIMES.iter().map(|(id, label)| choice(SharedString::from(format!("persona_runtime_{id}")), *label, p.runtime == *id, PersonaChange::Runtime((*id).into()), cx)).collect()))
        .child(labeled("Model", div().flex().flex_col().gap(px(6.0)).child(model_button).children(model_list)))
        .children(efforts.map(|list| {
            let mut chips = vec![choice("persona_effort_default", tr("Model's default"), p.effort.is_none(), PersonaChange::Effort(None), cx)];
            chips.extend(list.into_iter().enumerate().map(|(ix, e)| choice(("persona_effort", ix), effort_label(Some(e)), p.effort == Some(e), PersonaChange::Effort(Some(e)), cx)));
            group("Effort", chips)
        }))
        .child(group("Permissions", MODES.iter().enumerate().map(|(ix, m)| choice(("persona_mode", ix), mode_label(*m), p.permission_mode == *m, PersonaChange::Mode(*m), cx)).collect()))
        .when(p.runtime == OPENCODE, |d| d.child(labeled("OpenCode agent", Input::new(&inputs.persona_agent))))
        .child(labeled("Max turns per session", Input::new(&inputs.persona_max_turns)))
        .child(tools_section(p, inputs, c, cx))
        .child(labeled("Personality (soul.md)", Textarea::new(&inputs.persona_soul)))
        .child(labeled("Memory (MEMORY.md)", Textarea::new(&inputs.persona_memory)))
        .child(div().flex().items_center().gap(px(8.0))
            .child(Switch::new("persona_reflect_toggle").checked(p.reflect).on_change(move |checked, _, cx| {
                let _ = weak.update(cx, |view, cx| view.on_toggle_persona_reflect(*checked, cx));
            }))
            .child(Label::new(tr("Learn from closed sessions"))))
        .when(!creating, |d| d.child(eval_section(state)));

    div()
        .flex_1()
        .min_w_0()
        .h_full()
        .flex()
        .flex_col()
        .child(div().flex().items_center().px(px(20.0)).pt(px(12.0)).pb(px(8.0))
            .child(div().flex_1().font_weight(FontWeight::MEDIUM).child(if creating { tr("New persona").to_string() } else { format!("{} {}", tr("Edit"), p.name) }))
            .child(icon_button("persona_close", "close", 32.0, IconFill::Ghost, false, c)
                .on_click(cx.listener(|v, _, _, cx| v.on_change_persona(PersonaChange::Close, cx)))))
        .child(page_scroll("persona_editor_scroll").items_center().child(body))
        .child(div().px(px(20.0)).py(px(12.0)).border_t_1().border_color(c.border).flex().justify_center().child(
            pill_button("persona_save", if creating { tr("Create") } else { tr("Save") }, PillVariant::Primary).w_full().max_w(px(520.0))
                .on_click(cx.listener(|v, _, window, cx| v.on_save_persona(window, cx))),
        ))
        .into_any_element()
}
