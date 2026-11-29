//! ShellView side of the Browser panel: opens the project's shared browser, URL bar and history.
use crate::i18n::tr;
use crate::protocol::browser::{BrowserHistoryPayload, BrowserNavigatePayload, BrowserOpenPayload, BrowserSelectTabPayload, BrowserState, HistoryAction};
use crate::state::panel_state::RightPanelTab;
use crate::ui::panel::browser::BrowserHost;
use crate::ui::panel::screen::Screen;
use crate::ui::shell::ShellView;
use crate::ui::shell_screen::ScreenUi;
use gpui_kit::component::input::{InputEvent, InputState};
use gpui_kit::{AppContext, Context, Entity, Focusable, Subscription, Window};
use std::sync::Arc;

pub struct BrowserUi {
    pub url: Entity<InputState>,
    pub panel: ScreenUi,
    pub viewer: ScreenUi,
    _sub: Subscription,
}

impl BrowserUi {
    pub fn new(window: &mut Window, cx: &mut Context<ShellView>) -> Self {
        let url = cx.new(|cx| InputState::new(window, cx).placeholder(tr("Address or search")));
        let sub = cx.subscribe_in(&url, window, |view, state, event, _, cx| {
            if let InputEvent::PressEnter { .. } = event {
                let text = state.read(cx).value().trim().to_string();
                if !text.is_empty() {
                    view.screen_call(Screen::Panel, "browser.navigate", |project_dir| BrowserNavigatePayload { project_dir, url: text }, cx);
                }
            }
        });
        Self { url, panel: ScreenUi::new(cx), viewer: ScreenUi::new(cx), _sub: sub }
    }

    pub fn refresh_placeholders(&self, window: &mut Window, cx: &mut Context<ShellView>) {
        self.url.update(cx, |s, cx| s.set_placeholder(tr("Address or search"), window, cx));
    }
}

impl BrowserHost for ShellView {
    fn browser_url_input(&self) -> &Entity<InputState> {
        &self.browser_ui.url
    }

    fn on_browser_start(&mut self, cx: &mut Context<Self>) {
        self.open_browser_pane(true, cx);
    }

    fn on_browser_history(&mut self, action: HistoryAction, cx: &mut Context<Self>) {
        self.screen_call(Screen::Panel, "browser.history", |project_dir| BrowserHistoryPayload { project_dir, action }, cx);
    }

    fn on_browser_select_tab(&mut self, target_id: String, cx: &mut Context<Self>) {
        self.screen_call(Screen::Panel, "browser.selectTab", |project_dir| BrowserSelectTabPayload { project_dir, target_id }, cx);
    }
}

impl ShellView {
    /// Shows the active session's browser in the pane; with `start`, opens Chromium if it isn't running.
    pub fn open_browser_pane(&mut self, start: bool, cx: &mut Context<Self>) {
        let Some(dir) = self.state.active_session().map(|s| s.project_dir.clone()).filter(|d| !d.is_empty()) else { return };
        let pane = &mut self.state.panel.browser;
        pane.show_project(dir.clone());
        pane.loading = true;
        pane.watched_size = None;
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client.call::<_, BrowserState>("browser.open", &BrowserOpenPayload { project_dir: dir, start }).await;
            let _ = this.update(cx, |v, cx| {
                v.state.panel.browser.loading = false;
                match res {
                    Ok(s) => v.state.panel.browser.apply_state(s),
                    Err(e) => v.state.panel.browser.error = Some(e.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
    }

    /// Called on every render: both live screens, plus the Browser panel's URL bar.
    pub fn sync_browser(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let panel_visible = self.state.panel.tab == RightPanelTab::Browser;
        let viewer_visible = matches!(self.state.route, crate::state::app_state::AppRoute::ArtifactView { .. });
        self.sync_screen(Screen::Panel, panel_visible, window, cx);
        self.sync_screen(Screen::Viewer, viewer_visible, window, cx);
        if !panel_visible {
            return;
        }
        if let Some(url) = self.state.panel.browser.active_url().map(str::to_string) {
            let editing = self.browser_ui.url.read(cx).focus_handle(cx).is_focused(window);
            if !editing && self.browser_ui.url.read(cx).value() != url.as_str() {
                self.browser_ui.url.update(cx, |s, cx| s.set_value(url, window, cx));
            }
        }
    }
}
