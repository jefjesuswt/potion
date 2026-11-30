//! GPUI desktop control port (feature `control` only, docs/decisions/0044).
pub mod format;
pub mod handler;
pub mod protocol;
pub mod server;
pub mod snapshot;

#[cfg(test)]
mod control_test;
