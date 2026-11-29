//! Board header, filters, move-rejection banner and inline new-card composer.
use super::tile::status_style;
use super::BoardHost;
use crate::i18n::{fill, tr};
use crate::protocol::models::SessionSummary;
use crate::state::app_state::recent_folders_from;
use crate::state::board_state::{project_name, projects_of, BoardFilter, BoardState};
use crate::theme::PotionColors;
use crate::ui::kit::{
    banner, card, icon_button, pill_button, segment, IconFill, PillVariant, SegmentLook, Tone,
};
use gpui_kit::component::input::Input;
use gpui_kit::{
    div, px, Context, FontWeight, IntoElement, ParentElement, StatefulInteractiveElement, Styled,
};

pub fn render_board_header<V: BoardHost>(
    host: &V,
    board: &BoardState,
    sessions: &[SessionSummary],
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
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

    div()
        .flex()
        .flex_col()
        .child(header)
        .children(rejection_banner)
        .children(create_box)
}
