//! ShellView side of the sidebar: its menus and `on_navigate`, the one place that says what entering
//! each route prepares and loads.
use crate::protocol::models::SessionSettings;
use crate::state::app_state::{AppRoute, SettingsSection};

use crate::state::app_state::AppState;
use crate::state::environment_pref;
use crate::state::environments::EnvOptions;
use crate::ui::env_selector::EnvSelectorHost;
use crate::ui::kit::PopoverState;
use crate::ui::shell::ShellView;
use crate::ui::sidebar::SidebarHost;
use crate::ui::sidebar_state::SidebarUi;
use gpui_kit::{Context, Window};

impl EnvSelectorHost for ShellView {
    fn env_menu(&mut self) -> &mut PopoverState {
        &mut self.sidebar.env
    }

    fn on_environment_chosen(&mut self, cx: &mut Context<Self>) {
        cx.notify();
    }
}

impl SidebarHost for ShellView {
    fn sidebar_ui(&self) -> &SidebarUi {
        &self.sidebar
    }

    fn sidebar_ui_mut(&mut self) -> &mut SidebarUi {
        &mut self.sidebar
    }

    fn env_options(&self, state: &AppState, cx: &gpui_kit::App) -> EnvOptions {
        EnvOptions::build(&state.sessions, &self.board.read(cx).state.cards, &environment_pref::current())
    }

    fn cards_to_confirm(&self, cx: &gpui_kit::App) -> usize {
        self.board.read(cx).cards_to_confirm()
    }

    fn on_toggle_persona_expanded(&mut self, persona_id: String, cx: &mut Context<Self>) {
        if !self.sidebar.expanded.remove(&persona_id) {
            self.sidebar.expanded.insert(persona_id);
        }
        cx.notify();
    }

    fn on_navigate(&mut self, route: AppRoute, cx: &mut Context<Self>) {
        self.enter_route(route, cx);
        cx.notify();
        self.load_route_data(cx);
    }

    fn on_open_settings_at(&mut self, section: SettingsSection, window: &mut Window, cx: &mut Context<Self>) {
        self.settings.update(cx, |s, _| s.section = section);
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
        self.state.nav.navigate(AppRoute::Personas);
        self.edit_persona(persona_id, cx);
    }

    fn on_new_persona_from_sidebar(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.sidebar.plus.close(cx);
        self.state.nav.navigate(AppRoute::Personas);
        self.new_persona(window, cx);
    }

    fn on_open_settings(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.open_settings(window, cx);
    }

    fn on_select_task(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>) {
        self.open_task_output(session_id, task_id, cx);
    }
}

impl ShellView {
    /// Folder a new session proposes: the chosen environment, else the newest one used.
    fn proposed_folder(&self) -> Option<String> {
        environment_pref::current().dir().map(str::to_string).or_else(|| self.state.recent_folders().into_iter().next())
    }

    /// What changes when the user goes to `route`: drafts, leftovers of the previous screen and menus.
    fn enter_route(&mut self, route: AppRoute, cx: &mut Context<Self>) {
        match route {
            AppRoute::Chat { session_id: Some(id), .. } => {
                if self.state.active_session().map(|s| s.id.as_str()) != Some(id.as_str()) {
                    self.state.panel.changes = None;
                }
                self.state.nav.open_session(id);
            }
            AppRoute::Chat { session_id: None, persona_id: Some(persona_id) } => {
                let dir = self.proposed_folder();
                let settings = self.state.personas.iter().find(|p| p.id == persona_id).map(|p| SessionSettings {
                    model: p.model.clone(),
                    effort: p.effort,
                    permission_mode: p.permission_mode,
                });
                self.state.nav.start_draft(AppRoute::Chat { session_id: None, persona_id: Some(persona_id) }, dir, settings);
            }
            AppRoute::NewLooseSession { runtime } => {
                self.sidebar.plus.close(cx);
                let dir = self.proposed_folder();
                let runtime = runtime.or_else(|| self.default_loose_runtime(cx));
                self.state.nav.start_draft(AppRoute::NewLooseSession { runtime }, dir, None);
            }
            AppRoute::Debate { debate_id: None } => {
                self.sidebar.plus.close(cx);
                self.debates.update(cx, |d, _| d.enter(None));
                self.state.nav.navigate(route);
            }
            AppRoute::Debate { debate_id: Some(id) } => {
                self.debates.update(cx, |d, _| d.enter(Some(&id)));
                self.state.nav.navigate(AppRoute::Debate { debate_id: Some(id) });
            }
            other => self.state.nav.navigate(other),
        }
    }

    /// What the current route asks of the hub when the user arrives.
    fn load_route_data(&mut self, cx: &mut Context<Self>) {
        match self.state.nav.route().clone() {
            AppRoute::Chat { session_id: Some(id), .. } => self.load_history(id, cx),
            AppRoute::NewLooseSession { .. } => self.loose.update(cx, |l, cx| l.load_runtimes(cx)),
            AppRoute::LooseSessions => self.loose.update(cx, |l, cx| {
                l.load_runtimes(cx);
                l.load_sessions(cx);
            }),
            AppRoute::Board => self.board.update(cx, |b, cx| b.load(cx)),
            AppRoute::Routines => self.routines.update(cx, |r, cx| r.load(cx)),
            AppRoute::Artifacts => self.load_artifact_library(cx),
            _ => {}
        }
    }
}
