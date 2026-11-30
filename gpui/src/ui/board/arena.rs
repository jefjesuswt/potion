use crate::i18n::{fill, tr};
use crate::protocol::board::{Arena, ArenaStatus, Card, CardStatus, GateStatus};
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::BoardState;
use crate::theme::theme_colors;
use crate::ui::kit::{self, segment, SegmentLook};
use crate::ui::mascot::persona_mascot;
use gpui_kit::base::Disableable;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, Styled, Window};

/// Decided arena (0044): the judge only compares attempts whose gates passed. A winner without a score won
/// without a judge (it was the only green one); no winner and no green attempt means there was nothing to judge.
fn decided_header(arena: &Arena, personas: &[PersonaSummary]) -> String {
    let winner = arena.winner_id.as_deref().and_then(|wid| arena.attempts.iter().find(|a| a.id == wid));
    let green = arena.attempts.iter().any(|a| a.gate_run.as_ref().map_or(true, |g| g.status == GateStatus::Passed));
    match winner {
        Some(w) if w.score.is_none() => fill(tr("Arena · only {} passed the gates"), &[persona_name(&w.persona_id, personas)]),
        Some(w) => fill(tr("Arena · judge picks {}"), &[persona_name(&w.persona_id, personas)]),
        None if !green => tr("Arena · no attempt passed the gates").to_string(),
        None => tr("Arena · decided").to_string(),
    }
}

pub trait ArenaHost: Sized + 'static {
    fn on_toggle_arena_picker(&mut self, open: bool, cx: &mut Context<Self>);
    fn on_toggle_arena_persona(&mut self, persona_id: String, cx: &mut Context<Self>);
    fn on_start_arena(&mut self, card_id: String, cx: &mut Context<Self>);
    fn on_promote_attempt(&mut self, card_id: String, attempt_id: String, cx: &mut Context<Self>);
    fn on_discard_arena(&mut self, card_id: String, cx: &mut Context<Self>);
    fn on_open_arena_session(&mut self, session_id: String, window: &mut Window, cx: &mut Context<Self>);
}

pub fn render_arena_section<V: ArenaHost>(
    card: &Card,
    board: &BoardState,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let can_launch = matches!(card.status, CardStatus::Backlog | CardStatus::Ready)
        && card.arena.as_ref().is_none_or(|a| matches!(a.status, ArenaStatus::Promoted | ArenaStatus::Discarded));

    let mut box_el = kit::card(c.surface2, 16.0, 18.0, false, c).gap(px(8.0));
    // Nothing to show: no arena yet and the card can't start one from its column.
    if card.arena.is_none() && !can_launch {
        return div().into_any_element();
    }

    if let Some(arena) = &card.arena {
        let done = arena.attempts.iter().filter(|a| a.status == "done").count();
        let total = arena.attempts.len();
        let header = match arena.status {
            ArenaStatus::Running => fill(tr("Arena · {}/{} done"), &[&done.to_string(), &total.to_string()]),
            ArenaStatus::Judging => tr("Arena · judging…").to_string(),
            ArenaStatus::Decided => decided_header(arena, personas),
            ArenaStatus::Promoted => arena
                .promoted_id
                .as_deref()
                .and_then(|pid| arena.attempts.iter().find(|a| a.id == pid))
                .map(|w| fill(tr("Arena · kept {}"), &[persona_name(&w.persona_id, personas)]))
                .unwrap_or_else(|| tr("Arena · kept").to_string()),
            ArenaStatus::Discarded => tr("Arena · discarded").to_string(),
        };
        let open = !matches!(arena.status, ArenaStatus::Promoted | ArenaStatus::Discarded);
        let card_id_discard = card.id.clone();

        box_el = box_el
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(div().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(Label::new(header)))
                    .children(open.then(|| {
                        Button::new("arena_discard")
                            .danger()
                            .label(tr("Discard all"))
                            .on_click(cx.listener(move |v, _, _, cx| v.on_discard_arena(card_id_discard.clone(), cx)))
                    })),
            )
            .children(arena.error.as_ref().map(|e| {
                div().text_color(c.warn).child(Label::new(format!("{}: {e}", tr("The judge didn't answer"))))
            }))
            .children(arena.attempts.iter().map(|a| {
                let is_winner = arena.winner_id.as_deref() == Some(a.id.as_str());
                let cid = card.id.clone();
                let aid = a.id.clone();
                let gates_txt = if a.status != "done" {
                    tr("Working…").to_string()
                } else if let Some(gr) = &a.gate_run {
                    crate::state::pipeline::gate_summary(gr, 0)
                } else {
                    tr("done").to_string()
                };
                let diff_txt = match (a.added, a.removed) {
                    (Some(add), Some(rem)) => format!(" · +{add} −{rem}"),
                    _ => String::new(),
                };
                let score_txt = a.score.map(|s| format!("{s:.0}/10")).unwrap_or_default();

                kit::card(c.surface, 8.0, 8.0, true, c)
                    .id(gpui_kit::SharedString::from(format!("arena_attempt_{}", a.id)))
                    .border_color(if is_winner { c.ok } else { c.border })
                    .gap(px(4.0))
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .justify_between()
                            .child(div().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(Label::new(persona_name(&a.persona_id, personas).to_string())))
                            .children((!score_txt.is_empty()).then(|| div().text_color(c.ok).child(Label::new(score_txt)))),
                    )
                    .child(div().text_color(c.muted).child(Label::new(format!("{}{} · {}", gates_txt, diff_txt, a.branch))))
                    .children(a.reason.as_ref().map(|r| div().text_color(c.muted).child(Label::new(r.clone()))))
                    .child({
                        let sid = a.session_id.clone();
                        div()
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .child(
                                Button::new(gpui_kit::SharedString::from(format!("arena_chat_{}", a.id)))
                                    .ghost()
                                    .label(tr("Open chat"))
                                    .on_click(cx.listener(move |v, _, window, cx| {
                                        v.on_open_arena_session(sid.clone(), window, cx);
                                    })),
                            )
                            .children(open.then(|| {
                                Button::new(gpui_kit::SharedString::from(format!("promote_{}", a.id)))
                                    .outline()
                                    .label(tr("Keep this one"))
                                    .on_click(cx.listener(move |v, _, _, cx| v.on_promote_attempt(cid.clone(), aid.clone(), cx)))
                            }))
                    })
            }));
    }

    if can_launch && !board.arena_picker_open {
        box_el = box_el.child(
            Button::new("arena_start")
                .outline()
                .label(tr("Arena…"))
                .on_click(cx.listener(|v, _, _, cx| v.on_toggle_arena_picker(true, cx))),
        );
    } else if can_launch && board.arena_picker_open {
        let workers: Vec<_> = personas
            .iter()
            .filter(|p| !p.role.eq_ignore_ascii_case("coordinador"))
            .collect();
        let chosen_n = board.arena_selected_personas.len();
        let can_go = (2..=3).contains(&chosen_n);
        let cid = card.id.clone();

        box_el = box_el
            .child(div().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(Label::new(tr("Pick 2 or 3 personas:"))))
            .child(
                div().flex().flex_wrap().gap(px(6.0)).children(workers.into_iter().enumerate().map(|(ix, p)| {
                    let pid = p.id.clone();
                    let active = board.arena_selected_personas.contains(&p.id);
                    segment(("arena_pick", ix), p.name.clone(), active, SegmentLook::Toggle, Some(persona_mascot(p, 16.0, dark, None).into_any_element()))
                        .on_click(cx.listener(move |v, _, _, cx| v.on_toggle_arena_persona(pid.clone(), cx)))
                })),
            )
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    .child(
                        Button::new("arena_go")
                            .primary()
                            .disabled(!can_go)
                            .label(tr("Launch"))
                            .on_click(cx.listener(move |v, _, _, cx| v.on_start_arena(cid.clone(), cx))),
                    )
                    .child(
                        Button::new("arena_cancel")
                            .ghost()
                            .label(tr("Cancel"))
                            .on_click(cx.listener(|v, _, _, cx| v.on_toggle_arena_picker(false, cx))),
                    ),
            );
    }

    box_el.into_any_element()
}

fn persona_name<'a>(id: &'a str, personas: &'a [PersonaSummary]) -> &'a str {
    personas
        .iter()
        .find(|p| p.id == id)
        .map(|p| p.name.as_str())
        .unwrap_or(id)
}
