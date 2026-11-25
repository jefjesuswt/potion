pub mod arena;
pub mod detail;
pub mod tile;

#[cfg(test)]
mod board_test;

use self::detail::{render_card_detail, CardDetailHost};
use self::tile::{render_card_tile, CardTileHost, DraggedCard};
use crate::protocol::board::CardStatus;
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::BoardState;
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, Entity, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Window,
};

pub trait BoardHost: CardTileHost + CardDetailHost {
    fn new_card_title_input(&self) -> &Entity<InputState>;
    fn on_refresh_board(&mut self, cx: &mut Context<Self>);
    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>);
    fn on_create_card(&mut self, window: &mut Window, cx: &mut Context<Self>);
}

pub fn render_board_area<V: BoardHost>(
    host: &V,
    board: &BoardState,
    personas: &[PersonaSummary],
    sessions: &[SessionSummary],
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

    let mut col_elems = Vec::with_capacity(cols.len());
    for (ix, (status, title)) in cols.into_iter().enumerate() {
        let cards: Vec<_> = board.cards.iter().filter(|card| card.status == status).collect();
        let selected_id = board.selected_card_id.as_deref();
        let mut card_elems = Vec::with_capacity(cards.len());
        for card in &cards {
            card_elems.push(render_card_tile(
                card,
                selected_id == Some(card.id.as_str()),
                personas,
                sessions,
                dark,
                cx,
            ));
        }
        col_elems.push(
            div()
                .id(("board_col", ix))
                .w(px(260.0))
                .h_full()
                .flex_none()
                .rounded(px(12.0))
                .bg(c.surface2)
                .border_1()
                .border_color(c.border)
                .p(px(8.0))
                .flex()
                .flex_col()
                .gap(px(8.0))
                .on_drop::<DraggedCard>(cx.listener(move |v, drag: &DraggedCard, _, cx| {
                    v.on_move_card(drag.0.clone(), status, cx);
                }))
                .child(
                    div()
                        .flex()
                        .items_center()
                        .justify_between()
                        .px(px(4.0))
                        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(Label::new(title)))
                        .child(div().text_xs().text_color(c.muted).child(Label::new(cards.len().to_string()))),
                )
                .child(
                    div()
                        .id(("col_scroll", ix))
                        .flex_1()
                        .min_h_0()
                        .overflow_y_scroll()
                        .flex()
                        .flex_col()
                        .gap(px(8.0))
                        .children(card_elems),
                ),
        );
    }

    let columns_row = div()
        .id("board_columns_scroll")
        .flex_1()
        .min_h_0()
        .overflow_x_scroll()
        .p(px(12.0))
        .flex()
        .flex_row()
        .gap(px(10.0))
        .children(col_elems);

    div()
        .size_full()
        .flex()
        .flex_row()
        .child(
            div()
                .flex_1()
                .h_full()
                .min_w_0()
                .flex()
                .flex_col()
                .child(
                    div()
                        .px(px(14.0))
                        .py(px(8.0))
                        .border_b_1()
                        .border_color(c.border)
                        .bg(c.surface)
                        .flex()
                        .items_center()
                        .justify_between()
                        .child(div().text_sm().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child("Tablero"))
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .gap(px(6.0))
                                .child(Button::new("refresh_board_btn").ghost().label("Refrescar").on_click(cx.listener(|v, _, _, cx| v.on_refresh_board(cx))))
                                .child(Button::new("new_card_btn").primary().label("+ Nueva tarjeta").on_click(cx.listener(|v, _, _, cx| v.on_toggle_create_card(true, cx)))),
                        ),
                )
                .children(board.creating_card.then(|| {
                    div()
                        .px(px(14.0))
                        .py(px(8.0))
                        .border_b_1()
                        .border_color(c.border)
                        .bg(c.surface2)
                        .flex()
                        .items_center()
                        .gap(px(8.0))
                        .child(div().flex_1().child(Input::new(host.new_card_title_input())))
                        .child(Button::new("create_card_go").primary().label("Crear").on_click(cx.listener(|v, _, window, cx| v.on_create_card(window, cx))))
                        .child(Button::new("create_card_cancel").ghost().label("Cancelar").on_click(cx.listener(|v, _, _, cx| v.on_toggle_create_card(false, cx))))
                }))
                .child(columns_row),
        )
        .children(board.selected_card().map(|card| render_card_detail(host, card, board, personas, dark, cx)))
}
