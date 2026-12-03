//! Settings → Knowledge (`docs/features/conocimiento.md`): USER.md, per-persona MEMORY.md and reflect proposals.
use crate::i18n::tr;
use crate::protocol::persona::{MEMORY_MAX, USER_MAX};
use crate::state::app_state::AppState;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::icons::icon;
use crate::ui::kit::{
    card, empty_hint, list_row, loading, page_section, pill_button, progress, row_text, Density,
    PillVariant,
};
use crate::ui::mascot::persona_mascot;
use crate::ui::memory::render_proposals_section;
use crate::ui::memory::MemoryHost;
use crate::ui::phase4_inputs::Phase4Inputs;
use gpui_kit::component::input::Textarea;
use gpui_kit::component::label::Label;
use gpui_kit::component::Sizable;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, Hsla, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, Window,
};

const WARN_RATIO: f32 = 0.85;

fn usage_color(len: usize, max: usize, normal: Hsla, c: PotionColors) -> Hsla {
    if len > max {
        c.err
    } else if len as f32 / max as f32 > WARN_RATIO {
        c.warn
    } else {
        normal
    }
}

/// Settings → Knowledge: USER.md, each persona's MEMORY.md and the learnings to review.
pub trait KnowledgeHost: MemoryHost {
    fn knowledge_inputs(&self) -> &Phase4Inputs;
    fn on_save_user(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_toggle_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_save_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>);
}

pub fn render_knowledge_section<V: KnowledgeHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> Vec<AnyElement> {
    let dark = state.dark_mode;
    let c = theme_colors(dark);
    let inputs = host.knowledge_inputs();

    // 1. About you (USER.md)
    let user_len = inputs.user_profile.read(cx).value().chars().count();
    let user_count_color = usage_color(user_len, USER_MAX, c.muted, c);
    let about_you = page_section(
        "About you (USER.md)",
        Some("Every persona reads this: who you are, your preferences and habits. They add to it as they learn; the limit makes them keep only what matters."),
        vec![div()
            .py(px(12.0))
            .flex()
            .flex_col()
            .gap(px(10.0))
            .child(Textarea::new(&inputs.user_profile).h(px(180.0)))
            .children(state.phase4.user_error.as_ref().map(|err| {
                Label::new(err.clone())
                    .id("knowledge_user_error")
                    .text_color(c.err)
            }))
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(
                        Label::new(format!("{user_len}/{USER_MAX}"))
                            .id("knowledge_user_count")
                            .text_color(user_count_color),
                    )
                    .child(
                        pill_button("save_user_btn", tr("Save"), PillVariant::Primary)
                            .on_click(cx.listener(|v, _, w, cx| v.on_save_user(w, cx))),
                    ),
            )
            .into_any_element()],
        c,
    );

    // 2. Memory per persona
    let persona_rows: Vec<AnyElement> = if state.personas.is_empty() {
        vec![div()
            .py(px(12.0))
            .child(empty_hint(tr("No personas yet."), c))
            .into_any_element()]
    } else {
        state
            .personas
            .iter()
            .map(|p| {
                let pid = p.id.clone();
                let save_pid = p.id.clone();
                let expanded = state.phase4.knowledge_expanded.as_deref() == Some(p.id.as_str());
                let is_loading =
                    expanded && state.phase4.knowledge_loading.as_deref() == Some(p.id.as_str());
                let mem_len = if expanded
                    && !is_loading
                    && state.phase4.persona_profiles.contains_key(&p.id)
                {
                    Some(inputs.knowledge_memory.read(cx).value().chars().count())
                } else {
                    state
                        .phase4
                        .persona_profiles
                        .get(&p.id)
                        .map(|prof| prof.memory.chars().count())
                        .or(p.memory_chars)
                };

                let usage = mem_len.map(|len| {
                    let fraction = len as f32 / MEMORY_MAX as f32;
                    let bar_color = usage_color(len, MEMORY_MAX, c.info, c);
                    let text_color = usage_color(len, MEMORY_MAX, c.muted, c);
                    div()
                        .flex()
                        .items_center()
                        .gap(px(8.0))
                        .child(progress(fraction, 88.0, 6.0, bar_color, c))
                        .child(
                            Label::new(format!("{len}/{MEMORY_MAX}"))
                                .id(SharedString::from(format!("knowledge_usage_{}", p.id)))
                                .text_color(text_color),
                        )
                });

                let row = list_row(
                    SharedString::from(format!("knowledge_persona_{}", p.id)),
                    Density::Media,
                    expanded,
                    false,
                    c,
                )
                .on_click(cx.listener(move |v, _, w, cx| {
                    v.on_toggle_persona_memory(pid.clone(), w, cx)
                }))
                .child(persona_mascot(p, 32.0, dark, None))
                .child(row_text(
                    Label::new(p.name.clone())
                        .font_weight(FontWeight::MEDIUM),
                    None,
                ))
                .children(usage)
                .child(icon(
                    if expanded { "chevron-up" } else { "chevron-down" },
                    16.0,
                    c.muted,
                ));

                let editor = expanded.then(|| {
                    let body = card(c.surface2, 12.0, 12.0, false, c).gap(px(10.0)).mb(px(8.0));
                    if is_loading {
                        body.child(loading(None, c))
                    } else {
                        body.child(Textarea::new(&inputs.knowledge_memory).h(px(160.0)))
                            .children(state.phase4.knowledge_memory_error.as_ref().map(|err| {
                                Label::new(err.clone())
                                    .id("knowledge_memory_error")
                                    .text_color(c.err)
                            }))
                            .child(
                                div().flex().justify_end().child(
                                    pill_button(
                                        SharedString::from(format!("knowledge_save_{}", p.id)),
                                        tr("Save"),
                                        PillVariant::Primary,
                                    )
                                    .small()
                                    .on_click(cx.listener(move |v, _, w, cx| {
                                        v.on_save_persona_memory(save_pid.clone(), w, cx)
                                    })),
                                ),
                            )
                    }
                });

                div()
                    .py(px(4.0))
                    .flex()
                    .flex_col()
                    .gap(px(6.0))
                    .child(row)
                    .children(editor)
                    .into_any_element()
            })
            .collect()
    };

    let per_persona = page_section(
        "Memory per persona",
        Some("What each persona remembers across sessions. Tap a row to edit its MEMORY.md."),
        persona_rows,
        c,
    );

    // 3. Learnings to review
    let proposals = render_proposals_section(host, state, cx);

    vec![
        about_you.into_any_element(),
        per_persona.into_any_element(),
        proposals.into_any_element(),
    ]
}
