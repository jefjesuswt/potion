//! Spanish UI text keyed by the English source text (see `tr`), split by domain.
mod core;
mod debates;
mod kit;
mod nodes;
mod panel;
mod questions;
mod routines;
mod settings;

const TABLES: &[&[(&str, &str)]] = &[
    core::ENTRIES,
    debates::ENTRIES,
    settings::ENTRIES,
    panel::ENTRIES,
    questions::ENTRIES,
    kit::ENTRIES,
    routines::ENTRIES,
    nodes::ENTRIES,
];

pub fn all() -> impl Iterator<Item = &'static (&'static str, &'static str)> {
    TABLES.iter().flat_map(|t| t.iter())
}

pub fn lookup(en: &str) -> Option<&'static str> {
    all().find(|(k, _)| *k == en).map(|(_, v)| *v)
}
