//! ShellView side of the Browser pane: talks to the hub (`browser.*`, `artifact.*`) and keeps the watch alive.
use crate::i18n::tr;
use crate::protocol::browser::{
    Artifact, ArtifactOpenPayload, BrowserHistoryPayload, BrowserKeyPayload, BrowserMousePayload, BrowserNavigatePayload,
    BrowserOpenPayload, BrowserProjectPayload, BrowserSelectTabPayload, BrowserState, BrowserWatchPayload, HistoryAction,
};
use crate::state::panel_state::RightPanelTab;
use crate::ui::panel::browser::BrowserHost;
use crate::ui::shell::ShellView;
use gpui_kit::component::input::{InputEvent, InputState};
use gpui_kit::{AppContext, Bounds, Context, Entity, FocusHandle, Focusable, Pixels, Subscription, Task, Window};
use serde::Serialize;
use std::cell::Cell;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// The hub stops frames 60 s after the last `browser.watch`; renew well before.
const WATCH_RENEW: Duration = Duration::from_secs(20);
/// Hover moves are throttled; drags (a button held) always go through.
const MOVE_EVERY: Duration = Duration::from_millis(40);

pub struct BrowserUi {
    pub url: Entity<InputState>,
    pub focus: FocusHandle,
    pub bounds: Rc<Cell<Option<Bounds<Pixels>>>>,
    last_move: Cell<Instant>,
    renew: Option<Task<()>>,
    _sub: Subscription,
}

impl BrowserUi {
    pub fn new(window: &mut Window, cx: &mut Context<ShellView>) -> Self {
        let url = cx.new(|cx| InputState::new(window, cx).placeholder(tr("Address or search")));
        let sub = cx.subscribe_in(&url, window, |view, state, event, _, cx| {
            if let InputEvent::PressEnter { .. } = event {
                let text = state.read(cx).value().trim().to_string();
                if !text.is_empty() {
                    view.browser_call("browser.navigate", |project_dir| BrowserNavigatePayload { project_dir, url: text }, cx);
                }
            }
        });
        Self { url, focus: cx.focus_handle(), bounds: Rc::default(), last_move: Cell::new(Instant::now()), renew: None, _sub: sub }
    }
}

impl BrowserHost for ShellView {
    fn browser_focus(&self) -> &FocusHandle {
        &self.browser_ui.focus
    }

    fn browser_url_input(&self) -> &Entity<InputState> {
        &self.browser_ui.url
    }

    fn browser_bounds(&self) -> Rc<Cell<Option<Bounds<Pixels>>>> {
        self.browser_ui.bounds.clone()
    }

    fn on_browser_start(&mut self, cx: &mut Context<Self>) {
        self.open_browser_pane(true, cx);
    }

    fn on_browser_history(&mut self, action: HistoryAction, cx: &mut Context<Self>) {
        self.browser_call("browser.history", |project_dir| BrowserHistoryPayload { project_dir, action }, cx);
    }

    fn on_browser_select_tab(&mut self, target_id: String, cx: &mut Context<Self>) {
        self.browser_call("browser.selectTab", |project_dir| BrowserSelectTabPayload { project_dir, target_id }, cx);
    }

    fn on_browser_mouse(&mut self, mut input: BrowserMousePayload, cx: &mut Context<Self>) {
        if input.kind == "mouseMoved" && input.button == "none" {
            if self.browser_ui.last_move.get().elapsed() < MOVE_EVERY {
                return;
            }
            self.browser_ui.last_move.set(Instant::now());
        }
        self.browser_call("browser.mouse", move |project_dir| {
            input.project_dir = project_dir;
            input
        }, cx);
    }

    fn on_browser_key(&mut self, key: String, text: Option<String>, modifiers: u8, cx: &mut Context<Self>) {
        self.browser_call("browser.key", |project_dir| BrowserKeyPayload { project_dir, key, text, modifiers }, cx);
    }

    fn on_toggle_artifacts(&mut self, cx: &mut Context<Self>) {
        let pane = &mut self.state.panel.browser;
        pane.artifacts_open = !pane.artifacts_open;
        if pane.artifacts_open {
            self.load_artifacts(cx);
        }
        cx.notify();
    }

    fn on_open_artifact(&mut self, name: String, cx: &mut Context<Self>) {
        self.state.panel.browser.artifacts_open = false;
        let Some(project_dir) = self.state.panel.browser.project_dir.clone() else { return };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            let res = client.call::<_, BrowserState>("artifact.open", &ArtifactOpenPayload { project_dir, name }).await;
            let _ = this.update(cx, |v, cx| {
                if let Ok(s) = res {
                    // `browser.changed` events are newer than this reply: only use it if none came yet.
                    if v.state.panel.browser.state.as_ref().is_none_or(|cur| !cur.running) {
                        v.state.panel.browser.apply_state(s);
                    }
                    v.browser_ui.renew = None; // the browser may have just started: watch again
                    v.state.panel.browser.watched_size = None;
                }
                cx.notify();
            });
        })
        .detach();
        cx.notify();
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
        self.load_artifacts(cx);
        cx.notify();
    }

    /// Bottom menu → Artifacts: the active session's project artifacts, listed in the Browser panel.
    pub fn show_artifacts(&mut self, cx: &mut Context<Self>) {
        if self.state.active_session().is_none_or(|s| s.project_dir.is_empty()) {
            self.state.apply_hub_message(crate::protocol::HubMessage::Notice {
                level: crate::protocol::models::NoticeLevel::Info,
                message: tr("Open a session to see its project's artifacts.").to_string(),
            });
            cx.notify();
            return;
        }
        if self.state.panel.tab != RightPanelTab::Browser {
            self.state.panel.tab = RightPanelTab::Browser;
            self.open_browser_pane(false, cx);
        } else {
            self.load_artifacts(cx);
        }
        self.state.panel.browser.artifacts_open = true;
        cx.notify();
    }

    /// Called on every render: frees replaced frames, keeps the URL bar and the watch in step with the pane.
    pub fn sync_browser(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.state.panel.browser.decode_pending();
        for stale in self.state.panel.browser.stale_frames.drain(..) {
            cx.drop_image(stale, Some(window));
        }
        let visible = self.state.panel.tab == RightPanelTab::Browser;
        let running = self.state.panel.browser.state.as_ref().is_some_and(|s| s.running);
        if !visible || !running {
            if self.browser_ui.renew.take().is_some() {
                self.browser_call("browser.unwatch", |project_dir| BrowserProjectPayload { project_dir }, cx);
                self.state.panel.browser.watched_size = None;
            }
            return;
        }
        if let Some(url) = self.state.panel.browser.active_url().map(str::to_string) {
            let editing = self.browser_ui.url.read(cx).focus_handle(cx).is_focused(window);
            if !editing && self.browser_ui.url.read(cx).value() != url.as_str() {
                self.browser_ui.url.update(cx, |s, cx| s.set_value(url, window, cx));
            }
        }
        let Some(b) = self.browser_ui.bounds.get() else { return };
        let size = (f32::from(b.size.width).max(200.0) as u32, f32::from(b.size.height).max(150.0) as u32);
        if self.state.panel.browser.watched_size != Some(size) || self.browser_ui.renew.is_none() {
            self.state.panel.browser.watched_size = Some(size);
            self.browser_ui.renew = Some(self.watch_loop(size, cx));
        }
    }

    /// Sends `browser.watch` now and every [`WATCH_RENEW`] until replaced or dropped.
    fn watch_loop(&self, (width, height): (u32, u32), cx: &mut Context<Self>) -> Task<()> {
        let Some(project_dir) = self.state.panel.browser.project_dir.clone() else { return Task::ready(()) };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |_, cx| loop {
            let payload = BrowserWatchPayload { project_dir: project_dir.clone(), width, height };
            let _: Result<serde_json::Value, _> = client.call("browser.watch", &payload).await;
            cx.background_executor().timer(WATCH_RENEW).await;
        })
    }

    fn load_artifacts(&self, cx: &mut Context<Self>) {
        let Some(project_dir) = self.state.panel.browser.project_dir.clone() else { return };
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Ok(list) = client.call::<_, Vec<Artifact>>("artifacts.list", &BrowserProjectPayload { project_dir }).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.browser.artifacts = list;
                    cx.notify();
                });
            }
        })
        .detach();
    }

    /// Fire-and-forget call for the pane's project; failures show in the pane.
    fn browser_call<P: Serialize + 'static>(&self, method: &'static str, payload: impl FnOnce(String) -> P, cx: &mut Context<Self>) {
        let Some(project_dir) = self.state.panel.browser.project_dir.clone() else { return };
        let payload = payload(project_dir);
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Err(e) = client.call::<_, serde_json::Value>(method, &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.state.panel.browser.error = Some(e.to_string());
                    cx.notify();
                });
            }
        })
        .detach();
    }
}
