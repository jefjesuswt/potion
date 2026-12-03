use crate::i18n::tr;
use crate::protocol::board::CardStatus;
use crate::state::app_state::{AppRoute, AppState, SettingsSection};
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use crate::ui::kit::{dismissible, pill, PillSize, Tone};
use crate::ui::menu::menu_option;
use crate::ui::sidebar::SidebarHost;
use crate::ui::sidebar_state::SidebarUi;
use gpui_kit::base::TestSupportExt;
use gpui_kit::{
    div, px, Context, InteractiveElement, IntoElement, MouseButton, MouseDownEvent, ParentElement,
    StatefulInteractiveElement, Styled,
};

#[derive(Clone, Copy, PartialEq)]
enum Nav {
    Sessions,
    Board,
    Permissions,
    Routines,
    Artifacts,
    Settings,
}

/// Top-level navigation pages; Knowledge (USER.md, MEMORY.md, proposals), Evals and Skills & MCP live in Settings.
const ITEMS: [(Nav, &str, &str, &str, &str); 6] = [
    (Nav::Sessions, "loose_sessions_nav", "nav_menu_item_sessions", "chat", "Sessions"),
    (Nav::Board, "nav_board", "nav_menu_item_board", "board", "Board"),
    (Nav::Permissions, "nav_permissions", "nav_menu_item_permissions", "shield", "Permissions"),
    (Nav::Routines, "nav_routines", "nav_menu_item_routines", "clock", "Routines"),
    (Nav::Artifacts, "nav_artifacts", "nav_menu_item_artifacts", "file", "Artifacts"),
    (Nav::Settings, "nav_settings", "nav_menu_item_settings", "settings", "Settings"),
];

#[cfg(test)]
pub fn nav_item_ids() -> Vec<&'static str> {
    ITEMS.iter().map(|(_, id, _, _, _)| *id).collect()
}

/// Sidebar footer: the "Menu" row itself expands upward as a list (same width, background and radius,
/// no shadow or gap between the options and the trigger row).
pub fn nav_footer<V: SidebarHost>(state: &AppState, ui: &SidebarUi, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let current = match *state.nav.route() {
        AppRoute::LooseSessions | AppRoute::LooseSessionRead => Some(Nav::Sessions),
        AppRoute::Board => Some(Nav::Board),
        AppRoute::Permissions => Some(Nav::Permissions),
        AppRoute::Routines => Some(Nav::Routines),
        AppRoute::Artifacts | AppRoute::ArtifactView { .. } => Some(Nav::Artifacts),
        _ => None,
    };
    let to_confirm = state.board.cards.iter().filter(|card| card.status == CardStatus::Verified).count();
    let waiting = state.permissions.len() + state.questions.pending().count();
    let badge = |nav: Nav| match nav {
        Nav::Board if to_confirm > 0 => Some(pill(format!("{to_confirm} {}", tr("to confirm")), Tone::Ok, PillSize::Small, c)),
        Nav::Permissions if waiting > 0 => Some(pill(format!("{waiting} {}", tr("waiting")), Tone::Warn, PillSize::Small, c)),
        _ => None,
    };
    let (glyph, label) = current
        .and_then(|n| ITEMS.iter().find(|(i, ..)| *i == n))
        .map_or(("queue", "Menu"), |(_, _, _, g, l)| (*g, *l));
    // Closed: show what needs you (permissions first), so the badges aren't hidden in the menu.
    let summary = (!ui.nav.open).then(|| badge(Nav::Permissions).or_else(|| badge(Nav::Board))).flatten();

    let row = menu_option("nav_menu_row", glyph, tr(label), false, c)
        .rounded(px(12.0))
        .px(px(10.0))
        .on_mouse_down(MouseButton::Left, cx.listener(|v, e: &MouseDownEvent, w, cx| v.on_nav_row_down(e.position, w, cx)))
        .children(summary)
        .child(icon(if ui.nav.open { "chevron-down" } else { "chevron-up" }, 14.0, c.muted))
        .test_support();

    let expanded = if ui.nav.open {
        let options = div()
            .id("nav_menu_list")
            .w_full()
            .flex()
            .flex_col()
            .gap(px(1.0))
            .children(ITEMS.map(|(nav, id, item_id, glyph, label)| {
                div().id(item_id).w_full().child(
                    menu_option(id, glyph, tr(label), current == Some(nav), c)
                        .px(px(10.0))
                        .rounded(px(10.0))
                        .on_click(cx.listener(move |view, _, window, cx| {
                            view.on_close_nav_menu(None, cx);
                            match nav {
                                Nav::Sessions => view.on_navigate(AppRoute::LooseSessions, cx),
                                Nav::Board => view.on_navigate(AppRoute::Board, cx),
                                Nav::Permissions => view.on_navigate(AppRoute::Permissions, cx),
                                Nav::Routines => view.on_navigate(AppRoute::Routines, cx),
                                Nav::Artifacts => view.on_navigate(AppRoute::Artifacts, cx),
                                Nav::Settings => view.on_open_settings_at(SettingsSection::General, window, cx),
                            }
                        }))
                        .children(badge(nav))
                        .test_support(),
                )
                .test_support()
            }))
            .test_support();

        dismissible(
            div().w_full().rounded(px(12.0)).bg(c.surface2).flex().flex_col(),
            &ui.nav.focus,
            |v: &mut V, at, cx| v.on_close_nav_menu(at, cx),
            cx,
        )
        .id("nav_menu_shell")
        .child(options)
        .child(row)
        .test_support()
        .into_any_element()
    } else {
        div()
            .id("nav_menu_shell")
            .w_full()
            .rounded(px(12.0))
            .flex()
            .flex_col()
            .child(row)
            .test_support()
            .into_any_element()
    };

    div()
        .border_t_1()
        .border_color(c.border)
        .p(px(8.0))
        .child(expanded)
}
