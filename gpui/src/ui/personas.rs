use crate::i18n::tr;
use crate::protocol::persona::{ModelOption, PersonaSummary};
use crate::state::persona_editor_state::PersonaEditorState;
use crate::theme::theme_colors;
use crate::ui::persona_editor::persona_editor;
use crate::ui::inputs::PersonaInputs;
use crate::ui::kit::{empty_hint, icon_button, list_row, page_header, row_text, Density, IconFill};
use crate::ui::mascot::persona_mascot;
use crate::ui::sidebar_state::role_label;
use gpui_kit::{
    div, px, Context, FontWeight, IntoElement, ParentElement, SharedString, StatefulInteractiveElement, Styled,
    Window,
};

pub trait PersonasHost: Sized + 'static {
    fn persona_inputs(&self) -> &PersonaInputs;
    fn on_new_persona(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_edit_persona(&mut self, persona_id: String, cx: &mut Context<Self>);
    fn on_toggle_persona_reflect(&mut self, checked: bool, cx: &mut Context<Self>);
    fn on_save_persona(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_change_persona(&mut self, change: crate::ui::persona_change::PersonaChange, cx: &mut Context<Self>);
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

/// What the personas page shows: the editor's state and the lists it picks from.
pub struct PersonasPage<'a> {
    pub persona_editor: &'a PersonaEditorState,
    pub personas: &'a [PersonaSummary],
    pub models: &'a [ModelOption],
    pub dark_mode: bool,
}

pub fn render_personas_area<V: PersonasHost>(
    host: &V,
    state: &PersonasPage,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let phase = &state.persona_editor;

    let dark = state.dark_mode;
    let editing = phase.editing.as_ref().map(|p| p.id.as_str());
    let mut rows = Vec::with_capacity(state.personas.len());
    for persona in state.personas.iter() {
        let pid = persona.id.clone();
        rows.push(
            list_row(SharedString::from(format!("persona_item_{}", persona.id)), Density::Normal, editing == Some(persona.id.as_str()), false, c)
                .on_click(cx.listener(move |view, _, _, cx| view.on_edit_persona(pid.clone(), cx)))
                .child(persona_mascot(persona, 36.0, dark, None))
                .child(row_text(
                    div().font_weight(FontWeight::MEDIUM).child(persona.name.clone()),
                    Some(div().truncate().text_color(c.muted).child(format!("{} · {}", role_label(&persona.role), persona.model)).into_any_element()),
                )),
        );
    }

    let list = div()
        .w(px(320.0))
        .flex_none()
        .flex()
        .flex_col()
        .border_r_1()
        .border_color(c.border)
        .child(
            page_header(tr("Personas"), None, c).child(
                icon_button("persona_new", "plus", 44.0, IconFill::Surface, false, c)
                    .on_click(cx.listener(|view, _, window, cx| view.on_new_persona(window, cx))),
            ),
        )
        .child(div().px(px(22.0)).flex().flex_col().gap(px(2.0)).children(rows));

    let editor = match phase.editing.as_ref() {
        Some(profile) => persona_editor(host, profile, state, cx),
        None => div()
            .flex_1()
            .flex()
            .items_center()
            .justify_center()
            .child(empty_hint(tr("Pick a persona or create a new one."), c))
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
