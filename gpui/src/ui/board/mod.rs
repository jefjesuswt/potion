pub mod arena;
pub mod detail;
pub mod detail_actions;
pub mod evidence;
pub mod evidence_panel;
pub mod evidence_viewer;
pub mod gates;
pub mod inputs;
pub mod tile;

#[cfg(test)]
mod board_test;

use self::detail::{render_card_detail, CardDetailHost};
use self::evidence_viewer::render_evidence_viewer;
use self::tile::{render_card_tile, status_style, CardTileHost, DraggedCard};
use crate::i18n::{fill, tr};
use crate::protocol::board::CardStatus;
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::state::app_state::recent_folders_from;
use crate::state::board_state::{project_name, projects_of, BoardFilter, BoardState};
use crate::theme::theme_colors;
use crate::ui::kit::{
    banner, card, icon_button, pill_button, segment, IconFill, PillVariant, SegmentLook, Tone,
};
use gpui_kit::component::input::Input;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Window,
};

pub trait BoardHost: CardTileHost + CardDetailHost {
    fn on_refresh_board(&mut self, cx: &mut Context<Self>);
    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>);
    fn on_select_new_card_project(&mut self, dir: String, cx: &mut Context<Self>);
    fn on_create_card(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_set_board_filter(&mut self, filter: BoardFilter, cx: &mut Context<Self>);
    fn on_set_project_filter(&mut self, project: Option<String>, cx: &mut Context<Self>);
    fn on_dismiss_move_rejection(&mut self, cx: &mut Context<Self>);
}

pub fn render_board_area<V: BoardHost>(
    host: &V,
    board: &BoardState,
    personas: &[PersonaSummary],
    sessions: &[SessionSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    // Full-size evidence viewer (Compose `BoardRoute.kt` -> `EvidenceViewer`).
    if let (Some(open), Some(_)) = (board.selected_card(), board.open_evidence_id.as_deref()) {
        return render_evidence_viewer(host, open, board, personas, dark, cx).into_any_element();
    }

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
        let (title, _) = status_style(status);
        let cards: Vec<_> = board
            .cards
            .iter()
            .filter(|card| {
                card.status == status
                    && board.filter.keeps(card)
                    && board.project_filter.as_deref().is_none_or(|p| p == card.project_dir)
            })
            .collect();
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
        segment(id, label, board.filter == f, SegmentLook::Filled, None)
            .on_click(cx.listener(move |v, _, _, cx| v.on_set_board_filter(f, cx)))
    };

    let board_projects = projects_of(&board.cards);
    let project_bar = (board_projects.len() > 1).then(|| {
        div()
            .flex()
            .flex_wrap()
            .gap(px(6.0))
            .child(
                segment("board_proj_all", tr("All projects"), board.project_filter.is_none(), SegmentLook::Ghost, None)
                    .on_click(cx.listener(|v, _, _, cx| v.on_set_project_filter(None, cx))),
            )
            .children(board_projects.iter().enumerate().map(|(ix, dir)| {
                let active = board.project_filter.as_deref() == Some(dir.as_str());
                let dir_owned = dir.clone();
                segment(("board_proj", ix), project_name(dir).to_string(), active, SegmentLook::Ghost, None)
                    .on_click(cx.listener(move |v, _, _, cx| v.on_set_project_filter(Some(dir_owned.clone()), cx)))
            }))
    });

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
                .child(icon_button("refresh_board_btn", "refresh", 32.0, IconFill::Ghost, false, c).on_click(cx.listener(|v, _, _, cx| v.on_refresh_board(cx))))
                .child(
                    icon_button("new_card_btn", "plus", 44.0, IconFill::Surface, false, c)
                        .on_click(cx.listener(|v, _, _, cx| v.on_toggle_create_card(true, cx))),
                ),
        )
        .child(
            div()
                .flex()
                .flex_wrap()
                .items_center()
                .gap(px(8.0))
                .child(filter_pill("board_filter_all", tr("All"), BoardFilter::All, cx))
                .child(filter_pill("board_filter_verdict", tr("With verdict"), BoardFilter::WithVerdict, cx))
                .child(filter_pill("board_filter_blocked", tr("Blocked"), BoardFilter::Blocked, cx))
                .children(project_bar),
        );

    let rejection_banner = board.move_rejection.as_ref().map(|r| {
        let (to_lbl, _) = status_style(r.to);
        let heading = fill(tr("Can't move «{}» to {}"), &[&r.card_title, to_lbl]);
        div().px(px(24.0)).pt(px(8.0)).child(
            banner(Tone::Err, "shield", format!("{heading}: {}", r.message), c).child(
                icon_button("dismiss_move_rejection", "close", 28.0, IconFill::Ghost, false, c)
                    .on_click(cx.listener(|v, _, _, cx| v.on_dismiss_move_rejection(cx))),
            ),
        )
    });

    let mut create_projects = board_projects;
    for dir in recent_folders_from(sessions.iter().map(|s| s.project_dir.as_str())) {
        if !create_projects.contains(&dir) {
            create_projects.push(dir);
        }
    }
    let chosen_proj = board
        .new_card_project
        .as_deref()
        .or(board.project_filter.as_deref())
        .or_else(|| create_projects.first().map(String::as_str));

    let create_box = board.creating_card.then(|| {
        card(c.surface2, 16.0, 12.0, true, c)
            .mx(px(24.0))
            .mt(px(8.0))
            .gap(px(8.0))
            .child(Input::new(&host.board_inputs().title).appearance(false))
            .child(Input::new(&host.board_inputs().body).appearance(false))
            .children((!create_projects.is_empty()).then(|| {
                div().flex().flex_wrap().gap(px(6.0)).children(create_projects.iter().enumerate().map(|(ix, dir)| {
                    let selected = chosen_proj == Some(dir.as_str());
                    let dir_owned = dir.clone();
                    segment(("new_card_proj", ix), project_name(dir).to_string(), selected, SegmentLook::Ghost, None)
                        .on_click(cx.listener(move |v, _, _, cx| v.on_select_new_card_project(dir_owned.clone(), cx)))
                }))
            }))
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    .child(pill_button("create_card_go", tr("Create"), PillVariant::Primary).on_click(cx.listener(|v, _, window, cx| v.on_create_card(window, cx))))
                    .child(pill_button("create_card_cancel", tr("Cancel"), PillVariant::Ghost).on_click(cx.listener(|v, _, _, cx| v.on_toggle_create_card(false, cx)))),
            )
    });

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
                .children(rejection_banner)
                .children(create_box)
                .child(columns_row),
        )
        .children(board.selected_card().map(|card| render_card_detail(host, card, board, personas, dark, cx)))
        .into_any_element()
}
