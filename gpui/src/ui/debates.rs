//! New debate form and debate host trait (`docs/features/debates.md`, state 1).
use crate::i18n::tr;
use crate::protocol::debate::{Debate, DebateGoalKind};
use crate::protocol::persona::PersonaSummary;
use crate::theme::theme_colors;
use crate::ui::chat::new_chat::{render_folder_picker_options, NewChatDraft, NewChatHost};
pub use crate::ui::debate_draft::{
    build_goal, goal_kind_label, resolved_moderator_id, stored_goal_label, DebateDraftState,
};
use crate::ui::kit::{
    banner, icon_button, labeled, page, page_column, page_header, page_scroll, pill_button,
    section_label, segment, IconFill, PillVariant, SegmentLook, Tone, FORM_WIDTH,
};
use crate::ui::mascot::persona_mascot;
use gpui_kit::base::{Disableable, TestSupportExt};
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, Window,
};

pub trait DebateHost: NewChatHost + Sized + 'static {
    fn debate_draft(&self) -> &DebateDraftState;
    fn debate_draft_mut(&mut self) -> &mut DebateDraftState;
    fn on_start_debate(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_close_debate(&mut self, debate_id: String, with_outcome: bool, cx: &mut Context<Self>);
    fn on_steer_debate(&mut self, debate_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_approve_outcome(&mut self, debate_id: String, cx: &mut Context<Self>);
    fn on_discard_outcome(&mut self, debate_id: String, cx: &mut Context<Self>);
    fn on_redraft_outcome(&mut self, debate_id: String, cx: &mut Context<Self>);
    fn on_edit_outcome(&mut self, debate_id: String, window: &mut Window, cx: &mut Context<Self>);
    fn on_save_outcome_edit(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_cancel_outcome_edit(&mut self, cx: &mut Context<Self>);
    fn on_open_board_from_debate(&mut self, cx: &mut Context<Self>);
}

pub fn render_debate_area<V: DebateHost>(
    host: &V,
    debate: Option<&Debate>,
    personas: &[PersonaSummary],
    folder_draft: &NewChatDraft<'_>,
    dark: bool,
    connected: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    match debate {
        None => render_new_debate(host, personas, folder_draft, dark, cx).into_any_element(),
        Some(d) => crate::ui::debate_room::render_debate_room(host, d, personas, dark, connected, cx)
            .into_any_element(),
    }
}

fn render_new_debate<V: DebateHost>(
    host: &V,
    personas: &[PersonaSummary],
    folder_draft: &NewChatDraft<'_>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let draft = host.debate_draft();
    let question = draft.question_input.read(cx).value().to_string();
    let options = draft.option_values(cx);
    let selected: Vec<&PersonaSummary> =
        personas.iter().filter(|p| draft.selected_personas.contains(&p.id)).collect();
    let moderator = resolved_moderator_id(&selected, draft.moderator_id.as_deref());
    let can_start =
        build_goal(draft.goal_kind, &question, &options, folder_draft.project_dir, selected.len())
            .is_some();
    let needs_dir = draft.goal_kind.needs_project_dir();

    let goal_chips = div().flex().flex_wrap().gap(px(8.0)).children(
        DebateGoalKind::ALL.into_iter().map(|kind| {
            let id = SharedString::from(format!("debate_goal_{}", kind.as_str()));
            segment(id, goal_kind_label(kind), draft.goal_kind == kind, SegmentLook::Outline, None)
                .on_click(cx.listener(move |v, _, _, cx| {
                    v.debate_draft_mut().goal_kind = kind;
                    cx.notify();
                }))
        }),
    );

    let options_block = (draft.goal_kind == DebateGoalKind::Choose).then(|| {
        let can_remove = draft.option_inputs.len() > 2;
        let can_add = draft.option_inputs.len() < 5;
        div()
            .flex()
            .flex_col()
            .gap(px(8.0))
            .child(section_label(tr("Options"), false, c))
            .children(draft.option_inputs.iter().enumerate().map(|(i, opt)| {
                let id = SharedString::from(format!("debate_option_{i}"));
                div()
                    .flex()
                    .items_center()
                    .gap(px(6.0))
                    .child(div().flex_1().child(Input::new(&opt.input).id(id)))
                    .children(can_remove.then(|| {
                        let rm_id = SharedString::from(format!("debate_option_remove_{i}"));
                        icon_button(rm_id, "close", 28.0, IconFill::Ghost, false, c).on_click(
                            cx.listener(move |v, _, window, cx| {
                                v.debate_draft_mut().remove_option(i, window, cx);
                                cx.notify();
                            }),
                        )
                    }))
            }))
            .children(can_add.then(|| {
                div().flex().child(
                    pill_button("debate_add_option", tr("Add option"), PillVariant::Ghost)
                        .on_click(cx.listener(|v, _, window, cx| {
                            v.debate_draft_mut().add_option(window, cx);
                            cx.notify();
                        })),
                )
            }))
    });

    let folder_section = div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(section_label(
            if needs_dir { tr("Project folder (required)") } else { tr("Project folder") },
            false,
            c,
        ))
        .child(render_folder_picker_options(folder_draft, !needs_dir, c, cx));

    let moderator_section = moderator.map(|active_mod| {
        div()
            .id("debate_moderator")
            .flex()
            .flex_col()
            .gap(px(8.0))
            .child(section_label(tr("Moderator"), false, c))
            .child(div().flex().flex_wrap().gap(px(8.0)).children(selected.iter().map(|p| {
                let pid = p.id.clone();
                let id = SharedString::from(format!("debate_moderator_{}", p.id));
                segment(
                    id,
                    p.name.clone(),
                    active_mod == p.id.as_str(),
                    SegmentLook::Outline,
                    Some(persona_mascot(p, 18.0, dark, None).into_any_element()),
                )
                .on_click(cx.listener(move |v, _, _, cx| {
                    v.debate_draft_mut().moderator_id = Some(pid.clone());
                    cx.notify();
                }))
            })))
            .test_support()
    });

    let participants = div().flex().flex_wrap().gap(px(8.0)).children(personas.iter().map(|p| {
        let pid = p.id.clone();
        let active = draft.selected_personas.contains(&p.id);
        let id = SharedString::from(format!("debate_pick_{}", p.id));
        segment(
            id,
            p.name.clone(),
            active,
            SegmentLook::Toggle,
            Some(persona_mascot(p, 18.0, dark, None).into_any_element()),
        )
        .on_click(cx.listener(move |v, _, _, cx| {
            let d = v.debate_draft_mut();
            if !d.selected_personas.remove(&pid) {
                d.selected_personas.insert(pid.clone());
            }
            cx.notify();
        }))
    }));

    let turns_row = div()
        .flex()
        .items_center()
        .gap(px(10.0))
        .child(div().text_color(c.muted).child(format!("{}: {}", tr("Max turns"), draft.max_turns)))
        .child(pill_button("turns_minus", "-2", PillVariant::Ghost).on_click(cx.listener(
            |v, _, _, cx| {
                let d = v.debate_draft_mut();
                d.max_turns = d.max_turns.saturating_sub(2).max(2);
                cx.notify();
            },
        )))
        .child(pill_button("turns_plus", "+2", PillVariant::Ghost).on_click(cx.listener(
            |v, _, _, cx| {
                let d = v.debate_draft_mut();
                d.max_turns = (d.max_turns + 2).min(100);
                cx.notify();
            },
        )));

    // Dos columnas cuando cabe (qué se debate | quién y dónde); en una ventana estrecha bajan una debajo de otra.
    let col = || div().flex().flex_col().gap(px(16.0)).flex_1().min_w(px(360.0));
    let what = col()
        .child(goal_chips)
        .child(labeled(
            "What should come out of this?",
            Input::new(&draft.question_input).id("debate_goal_question"),
        ))
        .children(options_block)
        .child(labeled("Topic (optional)", Input::new(&draft.topic_input).id("debate_topic")));
    let who = col()
        .child(folder_section)
        .child(labeled("Pick at least 2 participants:", participants))
        .children(moderator_section)
        .child(turns_row);
    let column = page_column(FORM_WIDTH * 1.5 + 32.0)
        .px(px(24.0))
        .pb(px(24.0))
        .gap(px(16.0))
        .child(div().flex().flex_wrap().items_start().gap(px(32.0)).child(what).child(who))
        .children(
            draft.start_error.as_ref().map(|e| banner(Tone::Err, "shield", Label::new(e.clone()), c)),
        );

    let header = page_header(tr("New debate"), None, c).child(
        pill_button("start_debate_btn", tr("Start debate"), PillVariant::Primary)
            .disabled(!can_start)
            .on_click(cx.listener(|v, _, window, cx| v.on_start_debate(window, cx))),
    );

    page(c)
        .child(header)
        // Centrado en alto y ancho mientras cabe: un formulario corto no se queda pegado arriba con todo vacío debajo.
        .child(page_scroll("new_debate_scroll").child(
            div().min_h_full().flex().flex_col().justify_center().items_center().child(column),
        ))
}
