//! The shell's side of loose sessions: it lays out the `LooseSessionsView` entity for the list and the
//! read-only history, draws "New session" (that page is the shell's composer and folder picker) and acts
//! on `LooseEvent`.
use crate::protocol::loose::LooseRuntime;
use crate::state::app_state::AppRoute;
use crate::ui::sessions::loose_new::NewLooseHost;
use crate::ui::sessions::loose_view::{LooseEvent, LoosePage};
use crate::ui::shell::ShellView;
use gpui_kit::{AnyElement, Context, IntoElement, Window};

impl NewLooseHost for ShellView {
    fn on_select_new_loose_runtime(&mut self, runtime: LooseRuntime, cx: &mut Context<Self>) {
        self.state.nav.set_draft_settings(None);
        self.state.nav.navigate(AppRoute::NewLooseSession { runtime: Some(runtime) });
        cx.notify();
    }
}

impl ShellView {
    /// Renders `LooseSessions`, `LooseSessionRead` or `NewLooseSession` routes.
    pub fn render_loose_route(&mut self, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let dark = self.state.dark_mode;
        let page = match *self.state.nav.route() {
            AppRoute::LooseSessions => LoosePage::List,
            AppRoute::LooseSessionRead => LoosePage::Read,
            AppRoute::NewLooseSession { runtime } => return self.render_new_loose(runtime, window, cx),
            _ => return gpui_kit::div().into_any_element(),
        };
        self.loose.update(cx, |l, _| l.set_page(page, dark));
        self.loose.clone().into_any_element()
    }

    fn render_new_loose(&mut self, runtime: Option<LooseRuntime>, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let (runtimes, loaded) = {
            let loose = &self.loose.read(cx).state;
            (loose.runtimes.clone(), loose.runtimes_loaded)
        };
        let recent = self.state.recent_folders();
        let draft = crate::ui::chat::new_chat::NewChatDraft {
            project_dir: self.state.nav.draft_project_dir(),
            settings: self.state.nav.draft_settings(),
            recent_folders: &recent,
        };
        let footer_width = (f32::from(window.viewport_size().width) - 300.0 - 48.0).clamp(240.0, crate::ui::kit::READING_WIDTH);
        crate::ui::sessions::loose_new::render_new_loose_session(
            self,
            &runtimes,
            loaded,
            runtime,
            &draft,
            &self.state.models,
            footer_width,
            self.state.dark_mode,
            cx,
        )
        .into_any_element()
    }

    /// First installed loose runtime (the default of "New session").
    pub(crate) fn default_loose_runtime(&self, cx: &gpui_kit::App) -> Option<LooseRuntime> {
        self.loose.read(cx).state.default_runtime()
    }

    /// What the loose screens ask of the rest of the app.
    pub(crate) fn on_loose_event(&mut self, event: &LooseEvent, cx: &mut Context<Self>) {
        match event {
            LooseEvent::OpenRead => self.state.nav.navigate(AppRoute::LooseSessionRead),
            LooseEvent::BackToList => self.state.nav.navigate(AppRoute::LooseSessions),
            LooseEvent::Continued(session) => {
                let sid = session.id.clone();
                self.state.upsert_session(session.clone());
                self.state.nav.open_session(sid.clone());
                self.load_history(sid, cx);
            }
            LooseEvent::RuntimesLoaded(default) => {
                if let AppRoute::NewLooseSession { runtime: None } = *self.state.nav.route() {
                    self.state.nav.navigate(AppRoute::NewLooseSession { runtime: *default });
                }
            }
        }
        cx.notify();
    }
}
