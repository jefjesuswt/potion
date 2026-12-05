//! Test data for the settings screens: the app state plus what `SettingsView` owns in the app (knowledge
//! and pairing), so harnesses can render `SettingsPage` without the entity.
use super::settings::SettingsPage;
use crate::state::app_state::{AppState, SettingsSection};
use crate::state::knowledge_state::KnowledgeState;
use crate::state::nodes_state::NodePairState;
use crate::state::pairing_state::PairingState;

static NO_PAIR: NodePairState = NodePairState { info: None, error: None };

pub struct SettingsData {
    pub app: AppState,
    pub knowledge: KnowledgeState,
    pub pairing: PairingState,
    pub node_pair: NodePairState,
    pub section: SettingsSection,
}

impl From<AppState> for SettingsData {
    fn from(app: AppState) -> Self {
        Self { app, knowledge: KnowledgeState::default(), pairing: PairingState::default(), node_pair: NodePairState::default(), section: SettingsSection::default() }
    }
}

impl std::ops::Deref for SettingsData {
    type Target = AppState;
    fn deref(&self) -> &AppState {
        &self.app
    }
}

impl std::ops::DerefMut for SettingsData {
    fn deref_mut(&mut self) -> &mut AppState {
        &mut self.app
    }
}

impl SettingsData {
    pub fn page(&self) -> SettingsPage<'_> {
        SettingsPage { node_pair: &self.node_pair, ..page(&self.app, &self.knowledge, &self.pairing, self.section) }
    }
}

pub fn page<'a>(app: &'a AppState, knowledge: &'a KnowledgeState, pairing: &'a PairingState, section: SettingsSection) -> SettingsPage<'a> {
    SettingsPage {
        knowledge,
        pairing,
        services: &app.services,
        nodes: &app.nodes,
        node_pair: &NO_PAIR,
        connection: &app.connection,
        personas: &app.personas,
        models: &app.models,
        dark_mode: app.dark_mode,
        section,
    }
}
