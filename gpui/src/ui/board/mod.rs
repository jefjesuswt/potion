pub mod arena;
pub mod detail;
pub mod detail_actions;
pub mod evidence;
pub mod evidence_panel;
pub mod evidence_viewer;
pub mod gates;
mod header;
pub mod inputs;
pub mod pipeline_strip;
pub mod tile;
pub mod view;
mod view_actions;
mod view_detail;
mod view_evidence;

#[cfg(test)]
mod board_test;
#[cfg(test)]
mod view_test;

use self::detail::{render_card_detail, CardDetailHost};
use self::evidence_viewer::render_evidence_viewer;
use self::header::render_board_header;
use self::tile::{render_card_tile, status_style, CardTileHost, DraggedCard};
use crate::i18n::tr;
use crate::protocol::board::CardStatus;
use crate::protocol::models::{PermissionRequest, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::{BoardFilter, BoardState};
use crate::state::environments::card_env;
use crate::ui::env_selector::EnvSelectorHost;
use crate::state::questions_state::QuestionsState;
use crate::theme::theme_colors;
use gpui_kit::base::TestSupportExt;
use gpui_kit::{
    black, div, px, Context, FontWeight, InteractiveElement, IntoElement, MouseButton,
    ParentElement, StatefulInteractiveElement, Styled, Window,
};

/// Minimum Kanban column width so cards never squash or break words (State 14).
pub const MIN_COLUMN_WIDTH: f32 = 260.0;
pub const DEFAULT_COLUMN_WIDTH: f32 = 260.0;
pub const DETAIL_PANEL_WIDTH: f32 = 460.0;
/// Below this board area width, the card detail panel overlays instead of compressing columns.
pub const DETAIL_OVERLAY_THRESHOLD: f32 = 920.0;

pub fn should_overlay_detail(board_width: f32) -> bool {
    board_width < DETAIL_OVERLAY_THRESHOLD
}

pub fn detail_panel_width(board_width: f32) -> f32 {
    DETAIL_PANEL_WIDTH.min((board_width - 24.0).max(280.0))
}

pub trait BoardHost: CardTileHost + CardDetailHost + EnvSelectorHost {
    fn on_refresh_board(&mut self, cx: &mut Context<Self>);
    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>);
    fn on_select_new_card_project(&mut self, dir: String, cx: &mut Context<Self>);
    fn on_create_card(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_set_board_filter(&mut self, filter: BoardFilter, cx: &mut Context<Self>);
    fn on_dismiss_move_rejection(&mut self, cx: &mut Context<Self>);
}

#[allow(clippy::too_many_arguments)]
pub fn render_board_area<V: BoardHost>(
    host: &V,
    board: &BoardState,
    personas: &[PersonaSummary],
    sessions: &[SessionSummary],
    permissions: &[PermissionRequest],
    questions: &QuestionsState,
    board_width: f32,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    // Full-size evidence viewer (Compose `BoardRoute.kt` -> `EvidenceViewer`).
    if let (Some(open), Some(_)) = (board.selected_card(), board.open_evidence_id.as_deref()) {
        return render_evidence_viewer(host, open, board, personas, dark, cx).into_any_element();
    }

    let c = theme_colors(dark);
    let col_width = DEFAULT_COLUMN_WIDTH.max(MIN_COLUMN_WIDTH);
    let compact_strip = col_width < 290.0;
    let overlay_detail = should_overlay_detail(board_width);
    let cols = [
        CardStatus::Backlog,
        CardStatus::Ready,
        CardStatus::InProgress,
        CardStatus::Review,
        CardStatus::Verified,
        CardStatus::Done,
        CardStatus::Blocked,
    ];

    let env = crate::state::environment_pref::current();
    let mut col_elems = Vec::with_capacity(cols.len());
    for (ix, status) in cols.into_iter().enumerate() {
        let (title, _) = status_style(status);
        let cards: Vec<_> = board
            .cards
            .iter()
            .filter(|card| {
                card.status == status
                    && board.filter.keeps(card)
                    && env.keeps(Some(card_env(card)))
            })
            .collect();
        // Con filtro, las columnas vacías solo estorban (como en Compose): no se pintan.
        if board.filter != BoardFilter::All && cards.is_empty() {
            continue;
        }
        let selected_id = board.selected_card_id.as_deref();
        let mut card_elems = Vec::with_capacity(cards.len());
        for card in &cards {
            card_elems.push(render_card_tile(
                card,
                selected_id == Some(card.id.as_str()),
                personas,
                sessions,
                permissions,
                questions,
                board.prev_steps.get(&card.id).copied(),
                board.step_gens(&card.id),
                compact_strip,
                dark,
                cx,
            ));
        }
        col_elems.push(
            div()
                .id(("board_col", ix))
                .w(px(col_width))
                .min_w(px(MIN_COLUMN_WIDTH))
                .h_full()
                .flex_none()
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
                        .child(div().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(title))
                        .child(div().text_color(c.muted).child(cards.len().to_string())),
                )
                .child(
                    div()
                        .id(("col_scroll", ix))
                        .flex_1()
                        .min_h_0()
                        .overflow_y_scroll()
                        .flex()
                        .flex_col()
                        .gap(px(10.0))
                        .children(card_elems),
                )
                .test_support(),
        );
    }

    let columns_row = div()
        .id("board_columns_scroll")
        .flex_1()
        .min_h_0()
        .w_full()
        .overflow_x_scroll()
        .p(px(12.0))
        .flex()
        .flex_row()
        .items_stretch()
        .gap(px(8.0))
        .children(col_elems);

    let detail_w = detail_panel_width(board_width);
    let side_detail = (!overlay_detail)
        .then(|| board.selected_card())
        .flatten()
        .map(|card| render_card_detail(host, card, board, personas, sessions, detail_w, dark, cx));
    let overlay = overlay_detail
        .then(|| board.selected_card())
        .flatten()
        .map(|card| {
            div()
                .id("card_detail_overlay")
                .absolute()
                .inset_0()
                .bg(black().opacity(0.35))
                .flex()
                .justify_end()
                .on_click(cx.listener(|v, _, _, cx| v.on_close_detail(cx)))
                .child(
                    render_card_detail(host, card, board, personas, sessions, detail_w, dark, cx)
                        .shadow_lg()
                        .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation()),
                )
                .test_support()
        });

    // Vista «Archived»: las archivadas no salen en columnas (archivo-de-tarjetas.md, estados 4-5).
    if board.filter == BoardFilter::Archived {
        let mut archived: Vec<&crate::protocol::board::Card> = board.archived.iter().collect();
        archived.sort_by_key(|c| std::cmp::Reverse(c.updated_at));
        let list = div()
            .id("archived_list")
            .flex_1()
            .min_h_0()
            .overflow_y_scroll()
            .p(px(12.0))
            .flex()
            .flex_col()
            .gap(px(8.0))
            .test_support()
            .children(archived.is_empty().then(|| {
                div()
                    .id("archived_empty")
                    .p(px(32.0))
                    .text_color(c.muted)
                    .child(tr("No archived cards"))
                    .test_support()
            }))
            .children(archived.iter().map(|card| {
                let id = card.id.clone();
                let row_id = format!("archived_card_{}", card.id);
                div()
                    .id(row_id)
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    .px(px(12.0))
                    .py(px(8.0))
                    .cursor_pointer()
                    .on_click(cx.listener(move |v, _, window, cx| v.on_select_card(id.clone(), window, cx)))
                    .child(div().flex_1().text_color(c.fg).child(card.title.clone()))
                    .child(div().text_color(c.muted).child(status_style(card.status).0))
                    .test_support()
            }));
        let archived_detail = board.selected_card().map(|card| render_card_detail(host, card, board, personas, sessions, detail_w, dark, cx));
        return div()
            .relative()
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
                    .child(render_board_header(host, board, sessions, c, cx))
                    .child(list),
            )
            .children(archived_detail)
            .into_any_element();
    }

    div()
        .relative()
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
                .child(render_board_header(host, board, sessions, c, cx))
                .child(columns_row),
        )
        .children(side_detail)
        .children(overlay)
        .into_any_element()
}
