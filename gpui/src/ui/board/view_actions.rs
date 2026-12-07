//! BoardView handlers for board-level actions: filters, creating a card, selecting and opening owners.
use super::tile::CardTileHost;
use super::view::{BoardEvent, BoardView};
use super::BoardHost;
use crate::protocol::board_requests::CardCreatePayload;
use crate::state::board_state::BoardFilter;
use crate::state::environment_pref;
use crate::ui::env_selector::EnvSelectorHost;
use crate::ui::kit::PopoverState;
use gpui_kit::{Context, Window};

impl BoardHost for BoardView {
    fn on_set_board_filter(&mut self, filter: BoardFilter, cx: &mut Context<Self>) {
        self.state.filter = filter;
        cx.notify();
    }

    fn on_dismiss_move_rejection(&mut self, cx: &mut Context<Self>) {
        self.state.move_rejection = None;
        cx.notify();
    }

    fn on_refresh_board(&mut self, cx: &mut Context<Self>) {
        self.load(cx);
    }

    fn on_toggle_create_card(&mut self, open: bool, cx: &mut Context<Self>) {
        self.state.creating_card = open;
        if open && self.state.new_card_project.is_none() {
            self.state.new_card_project = environment_pref::current().dir().map(str::to_string);
        }
        cx.notify();
    }

    fn on_select_new_card_project(&mut self, dir: String, cx: &mut Context<Self>) {
        self.state.new_card_project = Some(dir);
        cx.notify();
    }

    fn on_create_card(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let title = self.inputs.title.read(cx).value().to_string();
        if title.trim().is_empty() {
            return;
        }
        let body = self.inputs.body.read(cx).value().to_string();
        let project_dir = self
            .state
            .new_card_project
            .clone()
            .or_else(|| environment_pref::current().dir().map(str::to_string))
            .or_else(|| self.context.active_project.clone())
            .or_else(|| self.state.cards.first().map(|c| c.project_dir.clone()))
            .or_else(|| self.context.recent_project.clone())
            .unwrap_or_else(|| ".".to_string());
        self.inputs.title.update(cx, |s, cx| s.set_value("", window, cx));
        self.inputs.body.update(cx, |s, cx| s.set_value("", window, cx));
        self.state.creating_card = false;
        let call = self.api.create_card(CardCreatePayload { project_dir, title, body, feature: None });
        cx.spawn(async move |this, cx| {
            if let Ok(card) = call.await {
                let _ = this.update(cx, |v, cx| {
                    let id = card.id.clone();
                    v.state.upsert_card(card);
                    v.state.select_card(Some(id));
                    cx.notify();
                });
            }
        })
        .detach();
        cx.notify();
    }
}

impl EnvSelectorHost for BoardView {
    fn env_menu(&mut self) -> &mut PopoverState {
        &mut self.inputs.env_menu
    }

    fn on_environment_chosen(&mut self, cx: &mut Context<Self>) {
        cx.notify();
    }
}

impl CardTileHost for BoardView {
    fn on_select_card(&mut self, card_id: String, window: &mut Window, cx: &mut Context<Self>) {
        self.state.move_rejection = None;
        // El borrador es de la tarjeta: al abrir otra, el campo amanece vacío. Reabrir la
        // misma no borra lo escrito.
        if self.state.selected_card_id.as_deref() != Some(card_id.as_str()) {
            self.state.select_card(Some(card_id));
            self.inputs.steer.update(cx, |s, cx| s.set_value("", window, cx));
        }
        cx.notify();
    }

    fn on_open_owner_chat(&mut self, session_id: String, _window: &mut Window, cx: &mut Context<Self>) {
        cx.emit(BoardEvent::OpenSession(session_id));
    }
}
