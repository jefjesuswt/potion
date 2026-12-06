//! Card detail action controls: column moves (all 7 + block reason), Assign picker and Ask for review picker.
use super::detail::CardDetailHost;
use crate::i18n::{fill, tr};
use crate::protocol::board::{Card, CardStatus};
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::{reviewers, BoardState};
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use crate::ui::kit::{
    card, list_row, pill_button, pill_input, section_label, segment, Density, PillVariant,
    SegmentLook,
};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::base::Disableable;
use crate::ui::mascot::persona_mascot;
use crate::ui::sidebar_state::role_label;
use gpui_kit::component::input::Input;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

pub fn render_move_and_actions<V: CardDetailHost>(
    host: &V,
    item: &Card,
    board: &BoardState,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let cols = [
        (CardStatus::Backlog, "Backlog"),
        (CardStatus::Ready, "Ready"),
        (CardStatus::InProgress, "In progress"),
        (CardStatus::Review, "Review"),
        (CardStatus::Verified, "Verified"),
        (CardStatus::Done, "Done"),
        (CardStatus::Blocked, "Blocked"),
    ];

    let move_row = div()
        .flex()
        .flex_wrap()
        .gap(px(6.0))
        .children(cols.into_iter().enumerate().map(|(ix, (st, lbl))| {
            let cid = item.id.clone();
            segment(("move_col", ix), tr(lbl), item.status == st, SegmentLook::Filled, None)
                .on_click(cx.listener(move |v, _, _, cx| v.on_move_card(cid.clone(), st, cx)))
        }));

    let block_box = (board.blocking_card_id.as_deref() == Some(item.id.as_str())).then(|| {
        let cid = item.id.clone();
        card(c.surface2, 12.0, 12.0, true, c)
            .gap(px(8.0))
            .child(
                div()
                    .font_weight(FontWeight::MEDIUM)
                    .text_color(c.fg)
                    .child(tr("Why is it blocked?")),
            )
            .child(Input::new(&host.board_inputs().block_reason))
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    .child(
                        pill_button("block_confirm_btn", tr("Block"), PillVariant::Danger)
                            .on_click(cx.listener(move |v, _, window, cx| {
                                v.on_block_card(cid.clone(), window, cx);
                            })),
                    )
                    .child(
                        pill_button("block_cancel_btn", tr("Cancel"), PillVariant::Ghost)
                            .on_click(cx.listener(|v, _, _, cx| v.on_cancel_block(cx))),
                    ),
            )
    });

    let assignable: Vec<&PersonaSummary> = personas
        .iter()
        .filter(|p| !p.role.eq_ignore_ascii_case("coordinador"))
        .collect();
    let elig_reviewers = reviewers(personas);
    let can_review = item.status == CardStatus::Review && !elig_reviewers.is_empty();
    let assign_open = board.assign_picker_open;
    let review_open = board.review_picker_open && can_review;

    let action_bar = div()
        .flex()
        .flex_wrap()
        .items_center()
        .gap(px(8.0))
        .children((!assignable.is_empty()).then(|| {
            pill_button("assign_btn", tr("Assign…"), PillVariant::Outline).on_click(cx.listener(
                move |v, _, _, cx| v.on_toggle_assign_picker(!assign_open, cx),
            ))
        }))
        .children(can_review.then(|| {
            pill_button("ask_review_btn", tr("Ask for review…"), PillVariant::Outline).on_click(
                cx.listener(move |v, _, _, cx| v.on_toggle_review_picker(!review_open, cx)),
            )
        }));

    let assign_picker = assign_open.then(|| {
        let cid = item.id.clone();
        card(c.surface2, 12.0, 8.0, true, c)
            .gap(px(4.0))
            .child(
                div()
                    .px(px(6.0))
                    .font_weight(FontWeight::MEDIUM)
                    .text_color(c.muted)
                    .child(tr("Assignees")),
            )
            .children(assignable.into_iter().enumerate().map(|(ix, p)| {
                let assigned = item.assignees.iter().any(|id| id == &p.id);
                let cid_i = cid.clone();
                let pid = p.id.clone();
                list_row(("assign_opt", ix), Density::Compact, assigned, true, c)
                    .on_click(cx.listener(move |v, _, _, cx| {
                        v.on_toggle_assignee(cid_i.clone(), pid.clone(), cx);
                    }))
                    .child(persona_mascot(p, 20.0, dark, None))
                    .child(
                        div()
                            .flex_1()
                            .text_color(c.fg)
                            .child(format!("{} · {}", p.name, role_label(&p.role))),
                    )
                    .children(assigned.then(|| icon("check", 16.0, c.ok)))
            }))
    });

    let review_picker = review_open.then(|| {
        let cid = item.id.clone();
        card(c.surface2, 12.0, 8.0, true, c)
            .gap(px(4.0))
            .child(
                div()
                    .px(px(6.0))
                    .font_weight(FontWeight::MEDIUM)
                    .text_color(c.muted)
                    .child(tr("Pick a reviewer")),
            )
            .children(elig_reviewers.into_iter().enumerate().map(|(ix, p)| {
                let cid_i = cid.clone();
                let pid = p.id.clone();
                let pname = p.name.clone();
                list_row(("review_opt", ix), Density::Compact, false, true, c)
                    .on_click(cx.listener(move |v, _, window, cx| {
                        v.on_request_review(cid_i.clone(), pid.clone(), pname.clone(), window, cx);
                    }))
                    .child(persona_mascot(p, 20.0, dark, None))
                    .child(
                        div()
                            .flex_1()
                            .text_color(c.fg)
                            .child(format!("{} · {}", p.name, role_label(&p.role))),
                    )
            }))
    });

    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(move_row)
        .children(block_box)
        .child(action_bar)
        .children(assign_picker)
        .children(review_picker)
}

/// Escribirle al worker sin abrir su chat: entra en su turno en curso (steer). Si el envío
/// falla, el texto se queda para reintentarlo (feature steer-desde-la-tarjeta, estados 1/5/6).
/// Se enseña solo con owner y sesión viva; quien decide es [`steer_target`].
pub fn render_steer_section<V: CardDetailHost>(
    host: &V,
    item: &Card,
    board: &BoardState,
    worker_name: &str,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let cid = item.id.clone();
    let empty = host.board_inputs().steer.read(cx).value().trim().is_empty();
    let sending = board.steer_sending.as_deref() == Some(item.id.as_str());
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(section_label(tr("Message the worker"), true, c))
        .child(
            div()
                .text_color(c.muted)
                .child(fill(tr("To {} · goes into their current turn"), &[worker_name])),
        )
        .child(
            div()
                .id("steer_field")
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(pill_input(Input::new(&host.board_inputs().steer), 44.0, None, c).flex_1())
                .child(
                    Button::new("steer_send_btn")
                        .primary()
                        .disabled(empty || sending)
                        .label(tr("Send"))
                        .on_click(cx.listener(move |v, _, window, cx| {
                            v.on_steer_worker(cid.clone(), window, cx);
                        })),
                ),
        )
}
