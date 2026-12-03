//! Navigation routes and settings pane sections.
use crate::protocol::loose::LooseRuntime;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AppRoute {
    Chat {
        session_id: Option<String>,
        persona_id: Option<String>,
    },
    Debate {
        debate_id: Option<String>,
    },
    LooseSessions,
    LooseSessionRead,
    NewLooseSession {
        runtime: Option<LooseRuntime>,
    },
    Board,
    Personas,
    Routines,
    Artifacts,
    /// One artifact in the viewer (its own browser, not the project's).
    ArtifactView {
        project_dir: String,
        name: String,
    },
    Permissions,
}

impl Default for AppRoute {
    fn default() -> Self {
        Self::Chat {
            session_id: None,
            persona_id: None,
        }
    }
}

/// Sections of the settings pane (same order and names as Compose `SettingsSection`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum SettingsSection {
    #[default]
    General,
    Knowledge,
    Providers,
    Personas,
    Sessions,
    Skills,
    Evals,
    Notifications,
    Hub,
}

impl SettingsSection {
    pub const ALL: [SettingsSection; 9] = [
        Self::General, Self::Knowledge, Self::Providers, Self::Personas, Self::Sessions,
        Self::Skills, Self::Evals, Self::Notifications, Self::Hub,
    ];

    /// English label and icon name.
    pub fn label_icon(self) -> (&'static str, &'static str) {
        match self {
            Self::General => ("General", "settings"),
            Self::Knowledge => ("Knowledge", "brain"),
            Self::Providers => ("Providers", "layers"),
            Self::Personas => ("Personas", "chat"),
            Self::Sessions => ("Sessions", "queue"),
            Self::Skills => ("Skills & MCP", "plug"),
            Self::Evals => ("Evals", "flask"),
            Self::Notifications => ("Notifications", "bell"),
            Self::Hub => ("Hub", "monitor"),
        }
    }
}
