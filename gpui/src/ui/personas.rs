use crate::protocol::persona::PersonaProfile;
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::personas_evals::eval_section;
use crate::ui::phase4_inputs::Phase4Inputs;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, Textarea};
use gpui_kit::component::label::Label;
use gpui_kit::component::switch::Switch;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, Window,
};

pub trait PersonasHost: Sized + 'static {
    fn persona_inputs(&self) -> &Phase4Inputs;
    fn on_new_persona(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_edit_persona(&mut self, persona_id: String, cx: &mut Context<Self>);
    fn on_toggle_persona_reflect(&mut self, checked: bool, cx: &mut Context<Self>);
    fn on_save_persona(&mut self, window: &mut Window, cx: &mut Context<Self>);
}

pub fn persona_id_from_name(name: &str) -> String {
    let mut out = String::new();
    let mut last_dash = false;
    for ch in name.trim().to_lowercase().chars() {
        let mapped = match ch {
            'á' | 'à' | 'ä' | 'â' | 'ã' => 'a',
            'é' | 'è' | 'ë' | 'ê' => 'e',
            'í' | 'ì' | 'ï' | 'î' => 'i',
            'ó' | 'ò' | 'ö' | 'ô' | 'õ' => 'o',
            'ú' | 'ù' | 'ü' | 'û' => 'u',
            'ñ' => 'n',
            'ç' => 'c',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        };
        if mapped == '-' {
            if !last_dash && !out.is_empty() {
                out.push('-');
                last_dash = true;
            }
        } else {
            out.push(mapped);
            last_dash = false;
        }
    }
    out.trim_matches('-').to_string()
}

pub fn render_personas_area<V: PersonasHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let phase = &state.phase4;

    let mut rows = Vec::with_capacity(state.personas.len());
    for persona in &state.personas {
        let pid = persona.id.clone();
        rows.push(
            div()
                .id(SharedString::from(format!("persona_item_{}", persona.id)))
                .cursor_pointer()
                .px(px(10.0))
                .py(px(7.0))
                .rounded(px(8.0))
                .bg(c.surface2)
                .on_click(cx.listener(move |view, _, _, cx| {
                    view.on_edit_persona(pid.clone(), cx);
                }))
                .child(Label::new(persona.name.clone()))
                .child(Label::new(persona.role.clone()).text_xs()),
        );
    }

    let list = div()
        .w(px(240.0))
        .flex_none()
        .flex()
        .flex_col()
        .gap(px(6.0))
        .p(px(10.0))
        .border_r_1()
        .border_color(c.border)
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(Label::new("Personas").font_weight(FontWeight::SEMIBOLD))
                .child(
                    Button::new("persona_new")
                        .primary()
                        .label("Nueva persona")
                        .on_click(cx.listener(|view, _, window, cx| {
                            view.on_new_persona(window, cx);
                        })),
                ),
        )
        .children(rows);

    let editor = match phase.editing_persona.as_ref() {
        Some(profile) => persona_editor(host, profile, phase.creating_persona, state, cx),
        None => div()
            .flex_1()
            .p(px(16.0))
            .child(Label::new("Selecciona una persona o crea una nueva."))
            .into_any_element(),
    };

    div()
        .size_full()
        .flex()
        .flex_row()
        .bg(c.bg)
        .text_color(c.fg)
        .child(list)
        .child(editor)
}

fn persona_editor<V: PersonasHost>(
    host: &V,
    profile: &PersonaProfile,
    creating: bool,
    state: &AppState,
    cx: &mut Context<V>,
) -> gpui_kit::AnyElement {
    let inputs = host.persona_inputs();
    let reflect = profile.reflect;
    let weak = cx.entity().downgrade();

    let fields = div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(field("Nombre", Input::new(&inputs.persona_name)))
        .child(field("Rol", Input::new(&inputs.persona_role)))
        .child(field("Modelo", Input::new(&inputs.persona_model)))
        .child(field(
            "Personality (soul.md)",
            Textarea::new(&inputs.persona_soul),
        ))
        .child(field(
            "Memory (MEMORY.md)",
            Textarea::new(&inputs.persona_memory),
        ))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(
                    Switch::new("persona_reflect_toggle")
                        .checked(reflect)
                        .label("Reflect")
                        .on_change(move |checked, _, cx| {
                            let _ = weak.update(cx, |view, cx| {
                                view.on_toggle_persona_reflect(*checked, cx);
                            });
                        }),
                )
                .child(Label::new("Aprender de sesiones cerradas")),
        )
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(
                    Button::new("persona_save")
                        .primary()
                        .label(if creating { "Crear" } else { "Guardar" })
                        .on_click(cx.listener(|view, _, window, cx| {
                            view.on_save_persona(window, cx);
                        })),
                ),
        );

    let body = div()
        .id("persona_editor_scroll")
        .flex_1()
        .min_h_0()
        .overflow_y_scroll()
        .p(px(16.0))
        .flex()
        .flex_col()
        .gap(px(14.0))
        .child(Label::new(if creating {
            format!("Nueva persona · {}", profile.name)
        } else {
            format!("Editar {}", profile.name)
        }))
        .child(fields);

    let with_evals = if creating {
        body
    } else {
        body.child(eval_section(state))
    };

    with_evals.into_any_element()
}

fn field(label: &'static str, control: impl IntoElement) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .gap(px(4.0))
        .child(Label::new(label).text_xs())
        .child(control)
}
