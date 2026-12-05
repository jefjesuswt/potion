//! The shell's side of the feature entities (Board, Routines, Debates): it lays each one out with what it
//! shows from the rest of the app, forwards the hub messages it owns, and acts on the events it sends.
use crate::client::ConnectionState;
use crate::protocol::HubMessage;
use crate::state::app_state::AppRoute;
use crate::ui::board::view::{BoardContext, BoardEvent};
use crate::ui::debates_view::{DebateContext, DebateEvent};
use crate::ui::shell::ShellView;
use crate::ui::playful::transitions::{card_reactions, routine_reaction};
use crate::ui::playful::react;
use crate::ui::sidebar::SidebarHost;
use gpui_kit::{AnyElement, Context, IntoElement};

impl ShellView {
    /// The Board entity with what it shows from the rest of the app (personas, sessions, permissions…).
    pub(crate) fn show_board(&mut self, width: f32, cx: &mut Context<Self>) -> AnyElement {
        let context = BoardContext {
            personas: self.state.personas.clone(),
            sessions: self.state.sessions.clone(),
            permissions: self.state.permissions.clone(),
            questions: self.state.questions.clone(),
            width,
            dark: self.state.dark_mode,
            active_project: self.state.active_session().map(|s| s.project_dir.clone()).filter(|d| !d.is_empty()),
            recent_project: self.state.recent_folders().into_iter().next(),
        };
        self.board.update(cx, |b, _| b.set_context(context));
        self.board.clone().into_any_element()
    }

    /// The Routines entity with the personas that can run a routine and the theme.
    pub(crate) fn show_routines(&mut self, cx: &mut Context<Self>) -> AnyElement {
        let (personas, dark) = (self.state.personas.clone(), self.state.dark_mode);
        self.routines.update(cx, |r, _| r.set_context(personas, dark));
        self.routines.clone().into_any_element()
    }

    /// The Debates entity with the open debate (none: the new-debate form) and the folder draft.
    pub(crate) fn show_debates(&mut self, cx: &mut Context<Self>) -> AnyElement {
        let context = DebateContext {
            debate: self.state.active_debate().cloned(),
            personas: self.state.personas.clone(),
            project_dir: self.state.nav.draft_project_dir().map(str::to_string),
            recent_folders: self.state.recent_folders(),
            dark: self.state.dark_mode,
            connected: matches!(self.state.connection, ConnectionState::Connected { .. }),
        };
        self.debates.update(cx, |d, _| d.set_context(context));
        self.debates.clone().into_any_element()
    }

    /// Hub messages a feature entity owns the state for (the rest goes to `AppState`).
    pub(crate) fn fan_out_to_features(&mut self, msg: &HubMessage, cx: &mut Context<Self>) {
        match msg {
            HubMessage::BoardChanged(card) => {
                let prev = self.board.read(cx).state.cards.iter().find(|c| c.id == card.id).cloned();
                for (moment, persona_id) in card_reactions(prev.as_ref(), card) {
                    react(moment, persona_id, cx);
                }
                self.board.update(cx, |b, cx| b.apply_card(card.clone(), cx));
            }
            HubMessage::RoutineChanged(routine) => {
                let prev = self.routines.read(cx).state.list.iter().find(|r| r.id == routine.id).cloned();
                if let Some((moment, persona_id)) = routine_reaction(prev.as_ref(), routine) {
                    react(moment, persona_id, cx);
                }
                self.routines.update(cx, |r, cx| r.apply_changed(routine.clone(), cx));
            }
            HubMessage::PlanChanged(plan) => self.plan.update(cx, |p, cx| p.apply_changed(plan.clone(), cx)),
            HubMessage::MemoryProposalChanged(p) => self.settings.update(cx, |s, cx| s.apply_proposal(p.clone(), cx)),
            HubMessage::RoutineDeleted { routine_id } => self.routines.update(cx, |r, cx| r.apply_deleted(routine_id, cx)),
            _ => {}
        }
    }

    /// What the Board asks of the rest of the app.
    pub(crate) fn on_board_event(&mut self, event: &BoardEvent, cx: &mut Context<Self>) {
        match event {
            BoardEvent::OpenSession(session_id) => {
                self.state.nav.open_session(session_id.clone());
                cx.notify();
                self.load_history(session_id.clone(), cx);
            }
            BoardEvent::SessionStarted(session) => {
                self.state.upsert_session(session.clone());
                cx.notify();
            }
        }
    }

    /// What the debate screens ask of the rest of the app.
    pub(crate) fn on_debate_event(&mut self, event: &DebateEvent, cx: &mut Context<Self>) {
        match event {
            DebateEvent::Started(debate) => {
                self.state.nav.navigate(AppRoute::Debate { debate_id: Some(debate.id.clone()) });
                self.state.upsert_debate(debate.clone());
            }
            DebateEvent::Updated(debate) => self.state.upsert_debate(debate.clone()),
            DebateEvent::DraftFolder(dir) => self.state.nav.set_draft_project_dir(dir.clone()),
            DebateEvent::OpenBoard => return SidebarHost::on_navigate(self, AppRoute::Board, cx),
        }
        cx.notify();
    }
}
