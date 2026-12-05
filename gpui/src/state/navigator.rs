//! Where the user is: the main route and the draft of a chat that isn't started yet (the settings overlay
//! keeps its own open/section in `SettingsView`).
//! The only owner of that state; screens read it and change it through these methods.
use super::routes::AppRoute;
use crate::protocol::models::SessionSettings;

#[derive(Debug, Default)]
pub struct Navigator {
    route: AppRoute,
    draft_project_dir: Option<String>,
    draft_settings: Option<SessionSettings>,
    /// Machine of a new loose session (`None` = the hub's).
    draft_node_id: Option<String>,
}

impl Navigator {
    pub fn route(&self) -> &AppRoute {
        &self.route
    }

    pub fn navigate(&mut self, route: AppRoute) {
        self.route = route;
    }

    /// The chat of an existing session.
    pub fn open_session(&mut self, session_id: String) {
        self.route = AppRoute::Chat { session_id: Some(session_id), persona_id: None };
    }

    /// With no chat chosen yet, shows `session_id` (the newest one).
    pub fn default_to_session(&mut self, session_id: &str) {
        if let AppRoute::Chat { session_id: None, persona_id: None } = self.route {
            self.open_session(session_id.to_string());
        }
    }

    /// A new chat: its folder and settings until the first message starts the session.
    pub fn start_draft(&mut self, route: AppRoute, project_dir: Option<String>, settings: Option<SessionSettings>) {
        self.draft_project_dir = project_dir;
        self.draft_settings = settings;
        self.draft_node_id = None;
        self.route = route;
    }

    pub fn draft_node_id(&self) -> Option<&str> {
        self.draft_node_id.as_deref()
    }

    /// Another machine: its folders and runtimes are different, so the folder choice starts over.
    pub fn set_draft_node_id(&mut self, node_id: Option<String>) {
        if self.draft_node_id != node_id {
            self.draft_project_dir = None;
        }
        self.draft_node_id = node_id;
    }

    pub fn draft_project_dir(&self) -> Option<&str> {
        self.draft_project_dir.as_deref()
    }

    pub fn set_draft_project_dir(&mut self, dir: Option<String>) {
        self.draft_project_dir = dir;
    }

    pub fn draft_settings(&self) -> Option<&SessionSettings> {
        self.draft_settings.as_ref()
    }

    pub fn set_draft_settings(&mut self, settings: Option<SessionSettings>) {
        self.draft_settings = settings;
    }
}
