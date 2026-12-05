//! Debates as their own GPUI entity: the new-debate form, steering and the outcome editor with their
//! inputs and handlers, talking to the hub through `DebatesApi`. The list of debates stays with the shell
//! (the sidebar shows it): the shell hands over the open debate (`DebateContext`) and gets every updated
//! debate back as a `DebateEvent`.
use crate::client::debates_api::DebatesApi;
use crate::protocol::debate::Debate;
use crate::protocol::persona::PersonaSummary;
use crate::ui::chat::new_chat::{browse_folder, NewChatDraft, NewChatHost};
use crate::ui::debates::{render_debate_area, DebateDraftState};
use gpui_kit::{Context, EventEmitter, IntoElement, Render, Window};
use std::rc::Rc;

/// What the debate screens show but don't own.
#[derive(Default)]
pub struct DebateContext {
    /// The open debate; `None` is the new-debate form.
    pub debate: Option<Debate>,
    pub personas: Rc<Vec<PersonaSummary>>,
    pub project_dir: Option<String>,
    pub recent_folders: Vec<String>,
    pub dark: bool,
    pub connected: bool,
}

/// What the debate screens ask of the rest of the app.
#[derive(Debug, Clone)]
pub enum DebateEvent {
    /// The hub started this debate: list it and open it.
    Started(Debate),
    /// A newer version of a debate (closed, steered, outcome changed).
    Updated(Debate),
    /// The folder of the debate being prepared (shared with the new-chat draft).
    DraftFolder(Option<String>),
    /// «Open the board» after an outcome added cards.
    OpenBoard,
}

pub struct DebatesView {
    pub(crate) api: Rc<dyn DebatesApi>,
    pub draft: DebateDraftState,
    pub(crate) context: DebateContext,
}

impl EventEmitter<DebateEvent> for DebatesView {}

impl DebatesView {
    pub fn new(api: Rc<dyn DebatesApi>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self { api, draft: DebateDraftState::new(window, cx), context: DebateContext::default() }
    }

    pub fn set_context(&mut self, context: DebateContext) {
        self.context = context;
    }

    /// Entering a debate route: the new form forgets its last error, another debate closes the outcome editor.
    pub fn enter(&mut self, debate_id: Option<&str>) {
        match debate_id {
            None => self.draft.start_error = None,
            Some(id) => {
                self.draft.outcome_error = None;
                if self.draft.outcome_editor.as_ref().is_some_and(|e| e.debate_id != id) {
                    self.draft.outcome_editor = None;
                }
            }
        }
    }
}

impl NewChatHost for DebatesView {
    fn on_select_new_chat_folder(&mut self, dir: Option<String>, cx: &mut Context<Self>) {
        cx.emit(DebateEvent::DraftFolder(dir));
    }

    fn on_browse_new_chat_folder(&mut self, cx: &mut Context<Self>) {
        browse_folder(cx, |_, path, cx| cx.emit(DebateEvent::DraftFolder(Some(path))));
    }
}

impl Render for DebatesView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let ctx = &self.context;
        let folder_draft = NewChatDraft { local_browse: true, project_dir: ctx.project_dir.as_deref(), settings: None, recent_folders: &ctx.recent_folders };
        render_debate_area(self, ctx.debate.as_ref(), &ctx.personas, &folder_draft, ctx.dark, ctx.connected, cx).into_any_element()
    }
}
