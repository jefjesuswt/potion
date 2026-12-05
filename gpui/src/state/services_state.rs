//! Local services UI state (Hub & SearXNG, `docs/features/servicios-locales.md`).
use crate::protocol::search::SearchStatus;
use crate::services::hub_launcher::is_local_hub_url;
use std::path::PathBuf;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HubOp {
    Starting,
    Restarting,
    Stopping,
}

#[derive(Debug, Clone, Default)]
pub struct ServicesState {
    pub potion_home: Option<PathBuf>,
    pub endpoint_url: Option<String>,
    pub hub_command: Option<String>,
    pub hub_op: Option<HubOp>,
    pub search: Option<SearchStatus>,
    pub search_busy: bool,
    pub error: Option<String>,
    /// Settings → Hub → «Version» (docs/features/actualizar.md).
    pub deploy: Option<crate::protocol::deploy::DeployInfo>,
}

impl ServicesState {
    /// True when the active hub is on this machine and `hubCommand` is configured.
    pub fn can_control_hub(&self) -> bool {
        self.endpoint_url.as_deref().is_some_and(is_local_hub_url)
            && self
                .hub_command
                .as_deref()
                .is_some_and(|c| !c.trim().is_empty())
    }
}
