pub mod arena;
pub mod detail;
pub mod evidence;
pub mod tile;

#[cfg(test)]
mod board_test;

use crate::i18n::tr;
use self::detail::{render_card_detail, CardDetailHost};
use self::tile::{render_card_tile, status_style, CardTileHost, DraggedCard};
use crate::protocol::board::CardStatus;
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::{BoardFilter, BoardState};
use crate::ui::chat::header::icon_button;
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::{
    div, px, Context, Entity, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Window,
};

pub trait BoardHost: CardTileHost + CardDetailHost {
    fn new_card_title_input(&self) -> &Entity<InputState>;
    fn on_refresh_board(&mut self, cx: &mut Context<Self>);
    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>);
    fn on_create_card(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_set_board_filter(&mut self, filter: BoardFilter, cx: &mut Context<Self>);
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
        CardStatus::Backlog,
        CardStatus::Ready,
        CardStatus::InProgress,
        CardStatus::Review,
        CardStatus::Verified,
        CardStatus::Done,
        CardStatus::Blocked,
    ];

    let mut col_elems = Vec::with_capacity(cols.len());
    for (ix, status) in cols.into_iter().enumerate() {
        let (title, _, _) = status_style(status, c);
        let cards: Vec<_> = board.cards.iter().filter(|card| card.status == status && board.filter.keeps(card)).collect();
        let selected_id = board.selected_card_id.as_deref();
        let mut card_elems = Vec::with_capacity(cards.len());
        for card in &cards {
            card_elems.push(render_card_tile(card, selected_id == Some(card.id.as_str()), personas, sessions, dark, cx));
        }
        col_elems.push(
            div()
                .id(("board_col", ix))
                .flex_grow(1.0)
                .flex_basis(px(220.0))
                .min_w(px(220.0))
                .max_w(px(360.0))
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
                        .items_baseline()
                        .gap(px(8.0))
                        .px(px(6.0))
                        .py(px(4.0))
                        .child(div().text_sm().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(title))
                        .child(div().text_xs().text_color(c.muted).child(cards.len().to_string())),
                )
                .child(
                    div()
                        .id(("col_scroll", ix))
                        .flex()
                        .flex_col()
                        .gap(px(10.0))
                        .children(card_elems),
                ),
        );
    }

    let filter_pill = |id: &'static str, label: &'static str, f: BoardFilter, cx: &mut Context<V>| {
        let on = board.filter == f;
        div()
            .id(id)
            .px(px(14.0))
            .py(px(6.0))
            .rounded_full()
            .cursor_pointer()
            .bg(if on { c.primary } else { c.surface2 })
            .text_sm()
            .font_weight(FontWeight::MEDIUM)
            .text_color(if on { c.on_primary } else { c.fg })
            .hover(move |s| if on { s } else { s.bg(c.surface3) })
            .on_click(cx.listener(move |v, _, _, cx| v.on_set_board_filter(f, cx)))
            .child(label)
    };

    let header = div()
        .px(px(24.0))
        .pt(px(12.0))
        .pb(px(6.0))
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(div().flex_1().min_h(px(44.0)).flex().items_center().text_2xl().font_weight(FontWeight::BOLD).text_color(c.fg).child(tr("Board")))
                .child(icon_button("refresh_board_btn", "refresh", false, c).on_click(cx.listener(|v, _, _, cx| v.on_refresh_board(cx))))
                .child(
                    icon_button("new_card_btn", "plus", false, c)
                        .size(px(44.0))
                        .bg(c.surface2)
                        .on_click(cx.listener(|v, _, _, cx| v.on_toggle_create_card(true, cx))),
                ),
        )
        .child(
            div()
                .flex()
                .gap(px(8.0))
                .child(filter_pill("board_filter_all", tr("All"), BoardFilter::All, cx))
                .child(filter_pill("board_filter_verdict", tr("With verdict"), BoardFilter::WithVerdict, cx))
                .child(filter_pill("board_filter_blocked", tr("Blocked"), BoardFilter::Blocked, cx)),
        );

    let columns_row = div()
        .id("board_columns_scroll")
        .flex_1()
        .min_h_0()
        .overflow_y_scroll()
        .p(px(16.0))
        .flex()
        .flex_row()
        .flex_wrap()
        .items_start()
        .gap(px(12.0))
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
                .child(header)
                .children(board.creating_card.then(|| {
                    div()
                        .mx(px(32.0))
                        .mb(px(8.0))
                        .p(px(8.0))
                        .rounded(px(16.0))
                        .bg(c.surface2)
                        .flex()
                        .items_center()
                        .gap(px(8.0))
                        .child(div().flex_1().child(Input::new(host.new_card_title_input()).appearance(false)))
                        .child(Button::new("create_card_go").primary().rounded(px(999.0)).label(tr("Create")).on_click(cx.listener(|v, _, window, cx| v.on_create_card(window, cx))))
                        .child(Button::new("create_card_cancel").ghost().rounded(px(999.0)).label(tr("Cancel")).on_click(cx.listener(|v, _, _, cx| v.on_toggle_create_card(false, cx))))
                }))
                .child(columns_row),
        )
        .children(board.selected_card().map(|card| render_card_detail(host, card, board, personas, dark, cx)))
}
