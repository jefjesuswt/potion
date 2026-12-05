//! The settings overlay as its own GPUI entity: Knowledge (USER.md, each persona's MEMORY.md, the
//! learnings to review), the phone pairing PIN and the appearance, with their inputs and handlers, talking
//! to the hub through `SettingsApi` and `PersonaApi`. It owns whether it is open and on which section. The
//! shell keeps what the rest of the app also uses (local services, the persona list, the connection): it hands them over with
//! `set_context` and acts on `SettingsEvent`.
use crate::client::persona_api::PersonaApi;
use crate::client::settings_api::SettingsApi;
use crate::client::ConnectionState;
use crate::launch::HubEndpoint;
use crate::protocol::memory::MemoryProposal;
use crate::protocol::persona::{ModelOption, PersonaProfile, PersonaSummary};
use crate::protocol::search::SearchControlAction;
use crate::state::app_state::SettingsSection;
use crate::state::knowledge_state::KnowledgeState;
use crate::state::pairing_state::PairingState;
use crate::state::services_state::ServicesState;
use crate::ui::inputs::{write_textarea, KnowledgeInputs, PairingInputs};
use crate::ui::settings::SettingsPage;
use crate::ui::settings_modal::render_settings_modal;
use gpui_kit::{Context, EventEmitter, FocusHandle, IntoElement, Render, Task, Window};
use std::rc::Rc;

/// What the overlay shows but doesn't own.
pub struct SettingsContext {
    pub personas: Rc<Vec<PersonaSummary>>,
    pub models: Rc<Vec<ModelOption>>,
    pub services: ServicesState,
    pub nodes: Rc<Vec<crate::protocol::nodes::NodeSummary>>,
    pub connection: ConnectionState,
    /// The open chat (where «look for learnings» looks).
    pub active_session: Option<String>,
    pub dark: bool,
}

/// What the overlay asks of the rest of the app.
#[derive(Debug, Clone)]
pub enum SettingsEvent {
    Close,
    SelectSection(SettingsSection),
    /// «Edit» on a persona: close Settings and open it in the Personas page.
    EditPersona(String),
    /// The theme or the motion setting changed (the shell repaints with the new colours).
    Appearance,
    /// The language changed: re-translate the placeholders.
    Language,
    /// MEMORY.md saved: the persona's summary changed.
    PersonaSaved(PersonaSummary),
    /// This app is now paired with another hub.
    Paired(HubEndpoint),
    StartHub,
    StopHub,
    RestartHub,
    /// «Check» / «Update» in Settings → Hub → «Version».
    CheckUpdate,
    StartUpdate,
    Search(SearchControlAction),
}

pub struct SettingsView {
    pub(crate) api: Rc<dyn SettingsApi>,
    pub(crate) personas_api: Rc<dyn PersonaApi>,
    pub knowledge: KnowledgeState,
    pub pairing: PairingState,
    pub node_pair: crate::state::nodes_state::NodePairState,
    pub knowledge_inputs: KnowledgeInputs,
    pub pairing_inputs: PairingInputs,
    pub focus: FocusHandle,
    pub(crate) pairing_timer: Option<Task<()>>,
    /// The overlay is shown, on this section.
    pub open: bool,
    pub section: SettingsSection,
    pub(crate) context: SettingsContext,
}

impl EventEmitter<SettingsEvent> for SettingsView {}

impl SettingsView {
    pub fn new(api: Rc<dyn SettingsApi>, personas_api: Rc<dyn PersonaApi>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self {
            api,
            personas_api,
            knowledge: KnowledgeState::default(),
            pairing: PairingState::default(),
            node_pair: Default::default(),
            knowledge_inputs: KnowledgeInputs::new(window, cx),
            pairing_inputs: PairingInputs::new(window, cx),
            focus: cx.focus_handle(),
            pairing_timer: None,
            open: false,
            section: SettingsSection::default(),
            context: SettingsContext {
                personas: Rc::default(),
                models: Rc::default(),
                nodes: Rc::default(),
                services: ServicesState::default(),
                connection: ConnectionState::NotPaired,
                active_session: None,
                dark: true,
            },
        }
    }

    pub fn set_context(&mut self, context: SettingsContext) {
        self.context = context;
    }

    /// True while Settings is open on `section`.
    pub fn is_at(&self, section: SettingsSection) -> bool {
        self.open && self.section == section
    }

    /// Never keep a PIN from a previous hub instance across disconnects and restarts.
    pub fn forget_pairing(&mut self) {
        self.pairing.info = None;
        self.pairing_timer = None;
    }

    /// A profile the persona editor just saved (Knowledge shows its MEMORY.md).
    pub fn cache_profile(&mut self, profile: PersonaProfile) {
        self.knowledge.profiles.insert(profile.id.clone(), profile);
    }

    /// `memory.proposal.changed` from the hub.
    pub fn apply_proposal(&mut self, proposal: MemoryProposal, cx: &mut Context<Self>) {
        self.knowledge.upsert_proposal(proposal);
        cx.notify();
    }

    pub fn load_user_profile(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let call = self.api.user_profile();
        cx.spawn_in(window, async move |this, cx| {
            let result = call.await;
            let _ = this.update_in(cx, |view, window, cx| {
                match result {
                    Ok(profile) => {
                        view.knowledge.user_profile = profile.text.clone();
                        view.knowledge.user_error = None;
                        write_textarea(&view.knowledge_inputs.user_profile, profile.text, window, cx);
                    }
                    Err(error) => view.knowledge.user_error = Some(error.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }

    /// The learnings waiting for a decision.
    pub fn load_memory(&mut self, cx: &mut Context<Self>) {
        let call = self.api.pending_proposals();
        cx.spawn(async move |this, cx| {
            let result = call.await;
            let _ = this.update(cx, |view, cx| {
                match result {
                    Ok(list) => {
                        view.knowledge.proposals = list;
                        view.knowledge.proposals_error = None;
                    }
                    Err(error) => view.knowledge.proposals_error = Some(error.to_string()),
                }
                cx.notify();
            });
        })
        .detach();
    }
}

impl Render for SettingsView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let ctx = &self.context;
        let page = SettingsPage {
            knowledge: &self.knowledge,
            pairing: &self.pairing,
            services: &ctx.services,
            nodes: &ctx.nodes,
            node_pair: &self.node_pair,
            connection: &ctx.connection,
            personas: &ctx.personas,
            models: &ctx.models,
            dark_mode: ctx.dark,
            section: self.section,
        };
        render_settings_modal(self, &page, &self.focus, cx).into_any_element()
    }
}
