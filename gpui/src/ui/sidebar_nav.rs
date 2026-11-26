use crate::i18n::tr;
use crate::protocol::board::CardStatus;
use crate::state::app_state::{AppRoute, AppState, SettingsSection};
use crate::ui::board::tile::pill;
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use crate::ui::menu::{menu_card, menu_option};
use crate::ui::sidebar::SidebarHost;
use crate::ui::sidebar_state::SidebarUi;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    anchored, deferred, div, point, px, Anchor, Context, InteractiveElement, IntoElement, MouseButton,
    MouseDownEvent, ParentElement, StatefulInteractiveElement, Styled,
};

#[derive(Clone, Copy, PartialEq)]
enum Nav {
    Board,
    Permissions,
    Routines,
    Memory,
    Artifacts,
    Settings,
}

/// Compose's five rows plus Artifacts; Evals and Skills & MCP live inside Settings so the list keeps its height.
const ITEMS: [(Nav, &str, &str, &str); 6] = [
    (Nav::Board, "nav_board", "board", "Board"),
    (Nav::Permissions, "nav_permissions", "shield", "Permissions"),
    (Nav::Routines, "nav_routines", "clock", "Routines"),
    (Nav::Memory, "nav_memory", "brain", "Memory"),
    (Nav::Artifacts, "nav_artifacts", "file", "Artifacts"),
    (Nav::Settings, "nav_settings", "settings", "Settings"),
];

/// Sidebar footer: one row (current section, attention badge, chevron) that opens the five
/// sections upward, like the account menu in Claude Code.
pub fn nav_footer<V: SidebarHost>(state: &AppState, ui: &SidebarUi, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let current = match state.route {
        AppRoute::Board => Some(Nav::Board),
        AppRoute::Permissions => Some(Nav::Permissions),
        AppRoute::Routines => Some(Nav::Routines),
        AppRoute::Memory => Some(Nav::Memory),
        AppRoute::Artifacts | AppRoute::ArtifactView { .. } => Some(Nav::Artifacts),
        AppRoute::Settings => Some(Nav::Settings),
        _ => None,
    };
    let to_confirm = state.board.cards.iter().filter(|card| card.status == CardStatus::Verified).count();
    let waiting = state.permissions.len() + state.questions.pending().count();
    let badge = |nav: Nav| match nav {
        Nav::Board if to_confirm > 0 => Some(pill(format!("{to_confirm} {}", tr("to confirm")), c.ok, c.ok_bg)),
        Nav::Permissions if waiting > 0 => Some(pill(format!("{waiting} {}", tr("waiting")), c.warn, c.warn_bg)),
        _ => None,
    };
    let (glyph, label) = current
        .and_then(|n| ITEMS.iter().find(|(i, ..)| *i == n))
        .map_or(("queue", "Menu"), |(_, _, g, l)| (*g, *l));
    // Closed: show what needs you (permissions first), so the badges aren't hidden in the menu.
    let summary = badge(Nav::Permissions).or_else(|| badge(Nav::Board));

    let menu = ui.nav_open.then(|| {
        deferred(
            anchored().anchor(Anchor::BottomLeft).offset(point(px(0.0), px(-6.0))).child(
                menu_card(c)
                    .w(px(260.0))
                    .on_mouse_down_out(cx.listener(|v, e: &MouseDownEvent, _, cx| v.on_close_nav_menu(Some(e.position), cx)))
                    .children(ITEMS.map(|(nav, id, glyph, label)| {
                        menu_option(id, glyph, tr(label), current == Some(nav), c)
                            .on_click(cx.listener(move |view, _, window, cx| {
                                view.on_close_nav_menu(None, cx);
                                match nav {
                                    Nav::Board => view.on_open_board(cx),
                                    Nav::Permissions => view.on_open_permissions(cx),
                                    Nav::Routines => view.on_open_routines(window, cx),
                                    Nav::Memory => view.on_open_memory(window, cx),
                                    Nav::Artifacts => view.on_open_artifacts(cx),
                                    Nav::Settings => view.on_open_settings_at(SettingsSection::General, window, cx),
                                }
                            }))
                            .children(badge(nav))
                    })),
            ),
        )
    });

    div()
        .border_t_1()
        .border_color(c.border)
        .p(px(8.0))
        .children(menu)
        .child(
            div()
                .id("nav_menu_row")
                .cursor_pointer()
                .flex()
                .items_center()
                .gap(px(10.0))
                .px(px(10.0))
                .py(px(8.0))
                .rounded(px(12.0))
                .when(ui.nav_open, |d| d.bg(c.surface2))
                .hover(move |d| d.bg(c.surface2))
                .on_mouse_down(MouseButton::Left, cx.listener(|v, e: &MouseDownEvent, _, cx| v.on_nav_row_down(e.position, cx)))
                .child(icon(glyph, 18.0, c.fg))
                .child(div().flex_1().text_sm().text_color(c.fg).child(tr(label)))
                .children(summary)
                .child(icon(if ui.nav_open { "chevron-down" } else { "chevron-up" }, 14.0, c.muted)),
        )
}
