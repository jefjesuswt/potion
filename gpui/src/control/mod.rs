//! GPUI desktop control port (feature `control` only, docs/decisions/0045).
pub mod format;
pub mod handler;
pub mod protocol;
pub mod server;
pub mod snapshot;
pub mod target;

#[cfg(test)]
mod control_test;
