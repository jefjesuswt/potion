//! Loose sessions (no persona) as their own GPUI entity: the list, the read-only history and the runtimes,
//! loaded through `LooseApi`. The route stays with the shell's `Navigator`: the view asks for it with
//! `LooseEvent`, and the shell tells it which page to show (`set_page`).
use super::loose::LooseSessionsHost;
use super::loose_list::render_loose_list;
use super::loose_read::render_loose_read;
use crate::client::loose_api::LooseApi;
use crate::i18n::tr;
use crate::protocol::loose::{LooseContinueMode, LooseContinuePayload, LooseHistoryPayload, LooseRuntime, LooseSession};
use crate::protocol::models::SessionSummary;
use crate::protocol::nodes::NodeSummary;
use crate::state::loose_state::LooseSessionsState;
use crate::theme::theme_colors;
use crate::ui::kit::empty_state;
use gpui_kit::{Context, EventEmitter, IntoElement, Render, Window};
use std::rc::Rc;

/// Which loose page the shell's route shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum LoosePage {
    #[default]
    List,
    Read,
}

/// What the loose screens ask of the rest of the app.
#[derive(Debug, Clone)]
pub enum LooseEvent {
    /// Show the read-only history (route `LooseSessionRead`).
    OpenRead,
    /// Back to the list (route `LooseSessions`).
    BackToList,
    /// The hub continued a loose session as this Potion session: list it and open its chat.
    Continued(SessionSummary),
    /// The installed runtimes arrived (a "New session" without runtime can now pick the first).
    RuntimesLoaded(Option<LooseRuntime>),
}

pub struct LooseSessionsView {
    api: Rc<dyn LooseApi>,
    pub state: LooseSessionsState,
    page: LoosePage,
    dark: bool,
    /// Machines paired with the hub, handed over by the shell with the page.
    nodes: Rc<Vec<NodeSummary>>,
}

impl EventEmitter<LooseEvent> for LooseSessionsView {}

impl LooseSessionsView {
    pub fn new(api: Rc<dyn LooseApi>) -> Self {
        Self { api, state: LooseSessionsState::default(), page: LoosePage::List, dark: true, nodes: Rc::default() }
    }

    pub fn set_page(&mut self, page: LoosePage, dark: bool, nodes: Rc<Vec<NodeSummary>>) {
        self.page = page;
        self.dark = dark;
        self.nodes = nodes;
    }

    /// Installed runtimes (`loose.runtimes`), on their own so the filters and "New session" don't wait for the list.
    pub fn load_runtimes(&mut self, cx: &mut Context<Self>) {
        let call = self.api.runtimes();
        cx.spawn(async move |this, cx| {
            if let Ok(runtimes) = call.await {
                let _ = this.update(cx, |v, cx| {
                    v.state.runtimes = runtimes;
                    v.state.runtimes_loaded = true;
                    cx.emit(LooseEvent::RuntimesLoaded(v.state.default_runtime()));
                    cx.notify();
                });
            }
        })
        .detach();
    }

    /// Every loose session (`loose.list`), without blocking the UI while slow runtimes answer.
    pub fn load_sessions(&mut self, cx: &mut Context<Self>) {
        self.state.loading = true;
        self.state.error = None;
        cx.notify();
        let call = self.api.list();
        cx.spawn(async move |this, cx| {
            let res = call.await;
            let _ = this.update(cx, |v, cx| {
                v.state.loading = false;
                match res {
                    Ok(sessions) => {
                        v.state.sessions = sessions;
                        v.state.error = None;
                    }
                    Err(err) => v.state.error = Some(err.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    /// Machine of the session being read (`None` = the hub's own).
    fn reading_node_id(&self) -> Option<String> {
        self.state.reading.as_ref().and_then(|r| r.session.node_id.clone())
    }

    /// Read-only history (`loose.history`) of the open session; stale answers are dropped.
    fn load_history(&self, runtime: LooseRuntime, id: String, cx: &mut Context<Self>) {
        let node_id = self.reading_node_id();
        let call = self.api.history(LooseHistoryPayload { runtime, id: id.clone(), limit: Some(200), offset: None, node_id });
        cx.spawn(async move |this, cx| {
            let res = call.await;
            let _ = this.update(cx, |v, cx| {
                let Some(read) = v.state.reading.as_mut() else { return };
                if read.session.runtime != runtime || read.session.id != id {
                    return;
                }
                read.loading = false;
                match res {
                    Ok(history) => {
                        read.history = Some(history);
                        read.error = None;
                    }
                    Err(err) => read.error = Some(err.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl LooseSessionsHost for LooseSessionsView {
    fn on_filter_loose_machine(&mut self, key: Option<String>, cx: &mut Context<Self>) {
        self.state.set_machine_filter(key);
        cx.notify();
    }

    fn on_refresh_loose_sessions(&mut self, cx: &mut Context<Self>) {
        self.load_runtimes(cx);
        self.load_sessions(cx);
    }

    fn on_filter_loose_runtime(&mut self, runtime: Option<LooseRuntime>, cx: &mut Context<Self>) {
        self.state.set_filter(runtime);
        cx.notify();
    }

    fn on_open_loose_session(&mut self, session: LooseSession, cx: &mut Context<Self>) {
        let (runtime, id) = (session.runtime, session.id.clone());
        self.state.open_session(session);
        cx.emit(LooseEvent::OpenRead);
        cx.notify();
        self.load_history(runtime, id, cx);
    }

    fn on_back_to_loose_list(&mut self, cx: &mut Context<Self>) {
        cx.emit(LooseEvent::BackToList);
    }

    fn on_continue_loose_session(&mut self, runtime: LooseRuntime, id: String, mode: LooseContinueMode, cx: &mut Context<Self>) {
        if let Some(read) = self.state.reading.as_mut() {
            read.continuing = true;
            read.continue_error = None;
        }
        cx.notify();
        let node_id = self.reading_node_id();
        let call = self.api.continue_session(LooseContinuePayload { runtime, id: id.clone(), mode, text: None, node_id });
        cx.spawn(async move |this, cx| {
            let res = call.await;
            let _ = this.update(cx, |v, cx| {
                match res {
                    Ok(session) => {
                        v.state.reading = None;
                        cx.emit(LooseEvent::Continued(session));
                    }
                    Err(err) => {
                        if let Some(read) = v.state.reading.as_mut().filter(|r| r.session.runtime == runtime && r.session.id == id) {
                            read.continuing = false;
                            read.continue_error = Some(err.to_string());
                        }
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn on_loose_just_read(&mut self, cx: &mut Context<Self>) {
        if let Some(read) = self.state.reading.as_mut() {
            read.read_only_dismissed = true;
        }
        cx.notify();
    }
}

impl Render for LooseSessionsView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        match (self.page, &self.state.reading) {
            (LoosePage::List, _) => {
                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
                render_loose_list(&self.state, &self.nodes, now, self.dark, cx).into_any_element()
            }
            (LoosePage::Read, Some(read)) => render_loose_read(read, &self.nodes, self.dark, cx).into_any_element(),
            (LoosePage::Read, None) => {
                empty_state("empty_state", Some(tr("No sessions found on this machine")), "", theme_colors(self.dark)).into_any_element()
            }
        }
    }
}
