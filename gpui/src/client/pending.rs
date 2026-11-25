use super::HubError;
use crate::protocol::HubMessage;
use async_channel::{Receiver, Sender, bounded};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Mutex;

struct State {
    next_id: u64,
    waiting: HashMap<String, Sender<Result<Value, HubError>>>,
}

/// Correlates outgoing requests with incoming `ack` / `error` replies by `id`.
pub struct PendingCalls {
    state: Mutex<State>,
}

impl Default for PendingCalls {
    fn default() -> Self {
        Self::new()
    }
}

impl PendingCalls {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(State {
                next_id: 0,
                waiting: HashMap::new(),
            }),
        }
    }

    pub fn open(&self) -> (String, Receiver<Result<Value, HubError>>) {
        let (tx, rx) = bounded(1);
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.next_id += 1;
        let id = format!("a{}", guard.next_id);
        guard.waiting.insert(id.clone(), tx);
        (id, rx)
    }

    pub fn forget(&self, id: &str) {
        let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.waiting.remove(id);
    }

    /// Returns `true` if `msg` completed a pending request.
    pub fn complete(&self, msg: &HubMessage) -> bool {
        let (reply_to, outcome) = match msg {
            HubMessage::Ack { reply_to, result } => (reply_to.as_str(), Ok(result.clone())),
            HubMessage::Error {
                reply_to: Some(reply_to),
                code,
                message,
            } => (
                reply_to.as_str(),
                Err(HubError::Hub {
                    code: code.clone(),
                    message: message.clone(),
                }),
            ),
            _ => return false,
        };

        let tx = {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            guard.waiting.remove(reply_to)
        };

        if let Some(tx) = tx {
            let _ = tx.try_send(outcome);
            true
        } else {
            false
        }
    }

    pub fn fail_all(&self, reason: &str) {
        let waiters: Vec<_> = {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            guard.waiting.drain().map(|(_, tx)| tx).collect()
        };
        for tx in waiters {
            let _ = tx.try_send(Err(HubError::Unavailable(reason.to_string())));
        }
    }
}
