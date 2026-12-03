//! Where the user is: the main route, the settings overlay and the draft of a chat that isn't started yet.
//! The only owner of that state; screens read it and change it through these methods.
use super::routes::{AppRoute, SettingsSection};
use crate::protocol::models::SessionSettings;

#[derive(Debug, Default)]
pub struct Navigator {
    route: AppRoute,
    settings_open: bool,
    settings_section: SettingsSection,
    draft_project_dir: Option<String>,
    draft_settings: Option<SessionSettings>,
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
        self.route = route;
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

    pub fn settings_open(&self) -> bool {
        self.settings_open
    }

    pub fn settings_section(&self) -> SettingsSection {
        self.settings_section
    }

    /// True while Settings is open on `section`.
    pub fn is_settings_at(&self, section: SettingsSection) -> bool {
        self.settings_open && self.settings_section == section
    }

    pub fn open_settings(&mut self) {
        self.settings_open = true;
    }

    pub fn close_settings(&mut self) {
        self.settings_open = false;
    }

    pub fn select_settings_section(&mut self, section: SettingsSection) {
        self.settings_section = section;
    }
}
