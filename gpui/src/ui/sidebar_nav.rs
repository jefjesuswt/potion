use crate::state::app_state::{AppRoute, AppState};
use crate::ui::sidebar::SidebarHost;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::{div, px, Context, IntoElement, ParentElement, Styled};

/// Phase 4 navigation row for the sidebar (Board / Personas / Rutinas / Memoria / Ajustes).
pub fn nav_row<V: SidebarHost>(state: &AppState, cx: &mut Context<V>) -> impl IntoElement {
    let is_board = matches!(state.route, AppRoute::Board);
    let is_personas = matches!(state.route, AppRoute::Personas);
    let is_routines = matches!(state.route, AppRoute::Routines);
    let is_memory = matches!(state.route, AppRoute::Memory);
    let is_settings = matches!(state.route, AppRoute::Settings);

    div()
        .px(px(10.0))
        .pt(px(8.0))
        .flex()
        .flex_col()
        .gap(px(4.0))
        .child(styled(
            Button::new("nav_board")
                .label(format!("Tablero ({})", state.board.cards.len()))
                .on_click(cx.listener(|view, _, _, cx| view.on_open_board(cx))),
            is_board,
        ))
        .child(styled(
            Button::new("nav_personas")
                .label("Personas")
                .on_click(cx.listener(|view, _, window, cx| view.on_open_personas(window, cx))),
            is_personas,
        ))
        .child(styled(
            Button::new("nav_routines")
                .label("Rutinas")
                .on_click(cx.listener(|view, _, window, cx| view.on_open_routines(window, cx))),
            is_routines,
        ))
        .child(styled(
            Button::new("nav_memory")
                .label("Memoria")
                .on_click(cx.listener(|view, _, window, cx| view.on_open_memory(window, cx))),
            is_memory,
        ))
        .child(styled(
            Button::new("nav_settings")
                .label("Ajustes")
                .on_click(cx.listener(|view, _, window, cx| view.on_open_settings(window, cx))),
            is_settings,
        ))
}

fn styled(button: Button, active: bool) -> Button {
    if active {
        button.primary()
    } else {
        button.ghost()
    }
}
