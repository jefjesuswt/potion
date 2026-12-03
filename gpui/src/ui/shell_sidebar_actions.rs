use crate::state::app_state::AppRoute;
use crate::ui::personas::PersonasHost;
use crate::ui::settings::SettingsHost;
use crate::ui::shell::ShellView;
use crate::ui::sidebar::SidebarHost;
use crate::ui::sidebar_state::SidebarUi;
use gpui_kit::{Context, Window};

impl SidebarHost for ShellView {
    fn sidebar_ui(&self) -> &SidebarUi {
        &self.sidebar
    }

    fn on_toggle_persona_expanded(&mut self, persona_id: String, cx: &mut Context<Self>) {
        if !self.sidebar.expanded.remove(&persona_id) {
            self.sidebar.expanded.insert(persona_id);
        }
        cx.notify();
    }

    fn on_open_permissions(&mut self, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Permissions;
        cx.notify();
    }

    fn on_open_settings_at(&mut self, section: crate::state::app_state::SettingsSection, window: &mut Window, cx: &mut Context<Self>) {
        self.state.settings_section = section;
        SidebarHost::on_open_settings(self, window, cx);
    }

    fn on_nav_row_down(&mut self, at: gpui_kit::Point<gpui_kit::Pixels>, window: &mut Window, cx: &mut Context<Self>) {
        self.sidebar.nav.toggle_at(at, window, cx);
    }

    fn on_close_nav_menu(&mut self, at: Option<gpui_kit::Point<gpui_kit::Pixels>>, cx: &mut Context<Self>) {
        self.sidebar.nav.dismiss(at, cx);
    }

    fn on_plus_btn_down(&mut self, at: gpui_kit::Point<gpui_kit::Pixels>, window: &mut Window, cx: &mut Context<Self>) {
        self.sidebar.plus.toggle_at(at, window, cx);
    }

    fn on_close_plus_menu(&mut self, at: Option<gpui_kit::Point<gpui_kit::Pixels>>, cx: &mut Context<Self>) {
        self.sidebar.plus.dismiss(at, cx);
    }

    fn on_edit_persona_from_sidebar(&mut self, persona_id: String, _window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Personas;
        self.on_edit_persona(persona_id, cx);
    }

    fn on_new_persona_from_sidebar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.sidebar.plus.close(cx);
        self.state.route = AppRoute::Personas;
        self.on_new_persona(window, cx);
    }

    fn on_new_loose_session(&mut self, cx: &mut Context<Self>) {
        self.sidebar.plus.close(cx);
        self.state.draft_project_dir = self.state.recent_folders().into_iter().next();
        self.state.draft_settings = None;
        let default_rt = self.state.loose.default_runtime();
        self.state.route = AppRoute::NewLooseSession { runtime: default_rt };
        cx.notify();
        self.load_loose_runtimes(cx);
    }

    fn on_open_loose_sessions(&mut self, cx: &mut Context<Self>) {
        self.state.route = AppRoute::LooseSessions;
        cx.notify();
        self.load_loose_runtimes(cx);
        self.load_loose_sessions(cx);
    }

    fn on_open_board(&mut self, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Board;
        cx.notify();
        self.load_board(cx);
    }

    fn on_open_personas(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Personas;
        cx.notify();
    }

    fn on_open_routines(&mut self, _window: &mut Window, cx: &mut Context<Self>) {
        self.state.route = AppRoute::Routines;
        cx.notify();
        self.load_routines(cx);
    }

    fn on_open_artifacts(&mut self, cx: &mut Context<Self>) {
        self.show_artifacts(cx);
    }

    fn on_open_settings(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.state.settings_open = true;
        self.settings_focus.focus(window, cx);
        cx.notify();
        self.load_user_profile(window, cx);
        self.load_memory(cx);
        SettingsHost::on_refresh_pairing(self, cx);
        self.refresh_search_status(cx);
    }

    fn on_select_persona(&mut self, persona_id: String, cx: &mut Context<Self>) {
        self.state.draft_project_dir = self.state.recent_folders().into_iter().next();
        self.state.draft_settings = self
            .state
            .personas
            .iter()
            .find(|p| p.id == persona_id)
            .map(|p| crate::protocol::models::SessionSettings {
                model: p.model.clone(),
                effort: p.effort,
                permission_mode: p.permission_mode,
            });
        self.state.route = AppRoute::Chat {
            session_id: None,
            persona_id: Some(persona_id),
        };
        cx.notify();
    }

    fn on_select_session(&mut self, session_id: String, _window: &mut Window, cx: &mut Context<Self>) {
        if self.state.active_session().map(|s| s.id.as_str()) != Some(session_id.as_str()) {
            self.state.panel.changes = None;
        }
        self.state.route = AppRoute::Chat {
            session_id: Some(session_id.clone()),
            persona_id: None,
        };
        cx.notify();
        self.load_history(session_id, cx);
    }

    fn on_new_debate(&mut self, cx: &mut Context<Self>) {
        self.sidebar.plus.close(cx);
        self.debate_draft.start_error = None;
        self.state.route = AppRoute::Debate { debate_id: None };
        cx.notify();
    }

    fn on_select_debate(&mut self, debate_id: String, cx: &mut Context<Self>) {
        self.debate_draft.outcome_error = None;
        if self.debate_draft.outcome_editor.as_ref().is_some_and(|e| e.debate_id != debate_id) {
            self.debate_draft.outcome_editor = None;
        }
        self.state.route = AppRoute::Debate {
            debate_id: Some(debate_id),
        };
        cx.notify();
    }

    fn on_select_task(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>) {
        self.open_task_output(session_id, task_id, cx);
    }
}
