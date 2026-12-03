use crate::i18n::tr;
pub mod api;
pub mod board_api;
pub mod debates_api;
pub mod routines_api;
pub mod http;
pub mod loose_api;
pub mod persona_api;
pub mod plan_api;
pub mod settings_api;
pub mod pending;
pub mod transport;
pub mod ws;

#[cfg(test)]
mod ws_test;

use std::fmt;
use std::future::Future;
use std::pin::Pin;

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// Connection state machine matching `ConnectionState.kt`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConnectionState {
    NotPaired,
    Connecting { attempt: u32 },
    Connected {
        hub_version: String,
        potion_version: Option<String>,
    },
    Disconnected { reason: String, retry_in_ms: u64 },
    Unauthorized,
}

/// Exponential backoff between reconnect attempts (1s, 2s, 4s... capped at `max_ms`).
#[derive(Debug, Clone, Copy)]
pub struct Backoff {
    pub base_ms: u64,
    pub max_ms: u64,
}

impl Default for Backoff {
    fn default() -> Self {
        Self {
            base_ms: 1_000,
            max_ms: 30_000,
        }
    }
}

impl Backoff {
    pub fn delay_for(self, attempt: u32) -> u64 {
        let shift = attempt.saturating_sub(1).min(20);
        self.base_ms.saturating_mul(1u64 << shift).min(self.max_ms)
    }
}

/// Error returned by hub RPC calls or transport failures.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HubError {
    Hub { code: String, message: String },
    Unavailable(String),
    Timeout,
    Codec(String),
}

impl fmt::Display for HubError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Hub { code, message } => write!(f, "{code}: {message}"),
            Self::Unavailable(msg) => f.write_str(msg),
            Self::Timeout => f.write_str(tr("The request to the hub timed out.")),
            Self::Codec(msg) => write!(f, "{}: {msg}", tr("Protocol error")),
        }
    }
}

impl std::error::Error for HubError {}

/// One live WebSocket connection split into send/recv operations for testability.
pub trait HubConnection: Send + Sync {
    fn send_text(&self, text: String) -> BoxFuture<'_, Result<(), String>>;
    fn recv_text(&self) -> BoxFuture<'_, Option<Result<String, String>>>;
    fn close(&self) -> BoxFuture<'_, ()>;
}

/// Transport edge for connecting to the hub (swapped for `FakeHubSocket` in tests).
pub trait HubSocket: Send + Sync {
    fn connect(&self, url: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>>;
}
