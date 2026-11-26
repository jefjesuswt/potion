//! ShellView side of the live screens (Browser panel, artifact viewer): input to the hub, frames freed
//! after paint, and `browser.watch` kept alive while a screen is visible.
use crate::protocol::browser::{BrowserKeyPayload, BrowserMousePayload, BrowserProjectPayload, BrowserWatchPayload};
use crate::state::browser_state::BrowserPaneState;
use crate::ui::panel::screen::{Screen, ScreenHost};
use crate::ui::shell::ShellView;
use gpui_kit::{Bounds, Context, FocusHandle, Pixels, Task, Window};
use serde::Serialize;
use std::cell::Cell;
use std::rc::Rc;
use std::sync::Arc;
use std::time::{Duration, Instant};

/// The hub stops frames 60 s after the last `browser.watch`; renew well before.
const WATCH_RENEW: Duration = Duration::from_secs(20);
/// Hover moves are throttled; drags (a button held) always go through.
const MOVE_EVERY: Duration = Duration::from_millis(40);

pub struct ScreenUi {
    pub focus: FocusHandle,
    pub bounds: Rc<Cell<Option<Bounds<Pixels>>>>,
    last_move: Cell<Instant>,
    renew: Option<Task<()>>,
}

impl ScreenUi {
    pub fn new(cx: &mut Context<ShellView>) -> Self {
        Self { focus: cx.focus_handle(), bounds: Rc::default(), last_move: Cell::new(Instant::now()), renew: None }
    }
}

impl ScreenHost for ShellView {
    fn screen_focus(&self, screen: Screen) -> &FocusHandle {
        &self.screen_ui(screen).focus
    }

    fn screen_bounds(&self, screen: Screen) -> Rc<Cell<Option<Bounds<Pixels>>>> {
        self.screen_ui(screen).bounds.clone()
    }

    fn on_screen_mouse(&mut self, screen: Screen, mut input: BrowserMousePayload, cx: &mut Context<Self>) {
        if input.kind == "mouseMoved" && input.button == "none" {
            let ui = self.screen_ui(screen);
            if ui.last_move.get().elapsed() < MOVE_EVERY {
                return;
            }
            ui.last_move.set(Instant::now());
        }
        self.screen_call(screen, "browser.mouse", move |project_dir| {
            input.project_dir = project_dir;
            input
        }, cx);
    }

    fn on_screen_key(&mut self, screen: Screen, key: String, text: Option<String>, modifiers: u8, cx: &mut Context<Self>) {
        self.screen_call(screen, "browser.key", |project_dir| BrowserKeyPayload { project_dir, key, text, modifiers }, cx);
    }
}

impl ShellView {
    fn screen_ui(&self, screen: Screen) -> &ScreenUi {
        match screen {
            Screen::Panel => &self.browser_ui.panel,
            Screen::Viewer => &self.browser_ui.viewer,
        }
    }

    fn screen_parts(&mut self, screen: Screen) -> (&mut BrowserPaneState, &mut ScreenUi) {
        match screen {
            Screen::Panel => (&mut self.state.panel.browser, &mut self.browser_ui.panel),
            Screen::Viewer => (&mut self.state.artifacts.viewer, &mut self.browser_ui.viewer),
        }
    }

    pub fn pane(&self, screen: Screen) -> &BrowserPaneState {
        match screen {
            Screen::Panel => &self.state.panel.browser,
            Screen::Viewer => &self.state.artifacts.viewer,
        }
    }

    /// The screen's browser may have (re)started: send `browser.watch` again on the next paint.
    pub fn rewatch(&mut self, screen: Screen) {
        let (pane, ui) = self.screen_parts(screen);
        ui.renew = None;
        pane.watched_size = None;
    }

    /// On every render: decodes the newest frame, frees replaced ones, and watches while `visible`.
    pub fn sync_screen(&mut self, screen: Screen, visible: bool, window: &mut Window, cx: &mut Context<Self>) {
        let client = Arc::clone(&self.client);
        let (pane, ui) = self.screen_parts(screen);
        pane.decode_pending();
        for stale in pane.stale_frames.drain(..) {
            cx.drop_image(stale, Some(window));
        }
        let running = pane.state.as_ref().is_some_and(|s| s.running);
        let Some(project_dir) = pane.project_dir.clone() else { return };
        if !visible || !running {
            if ui.renew.take().is_some() {
                pane.watched_size = None;
                cx.spawn(async move |_, _| {
                    let _: Result<serde_json::Value, _> = client.call("browser.unwatch", &BrowserProjectPayload { project_dir }).await;
                })
                .detach();
            }
            return;
        }
        let Some(b) = ui.bounds.get() else { return };
        let (width, height) = (f32::from(b.size.width).max(200.0) as u32, f32::from(b.size.height).max(150.0) as u32);
        if pane.watched_size != Some((width, height)) || ui.renew.is_none() {
            pane.watched_size = Some((width, height));
            ui.renew = Some(cx.spawn(async move |_, cx| loop {
                let payload = BrowserWatchPayload { project_dir: project_dir.clone(), width, height };
                let _: Result<serde_json::Value, _> = client.call("browser.watch", &payload).await;
                cx.background_executor().timer(WATCH_RENEW).await;
            }));
        }
    }

    /// Fire-and-forget call for the screen's browser; failures show on that screen.
    pub fn screen_call<P: Serialize + 'static>(&self, screen: Screen, method: &'static str, payload: impl FnOnce(String) -> P, cx: &mut Context<Self>) {
        let Some(project_dir) = self.pane(screen).project_dir.clone() else { return };
        let payload = payload(project_dir);
        let client = Arc::clone(&self.client);
        cx.spawn(async move |this, cx| {
            if let Err(e) = client.call::<_, serde_json::Value>(method, &payload).await {
                let _ = this.update(cx, |v, cx| {
                    v.screen_parts(screen).0.error = Some(e.to_string());
                    cx.notify();
                });
            }
        })
        .detach();
    }
}
