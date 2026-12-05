//! A persona's permissions without typing rules (docs/features/permisos-persona.md): the usual rules of
//! `protocol/examples/tool-rules.json` as Allow / Ask / Deny, and the rest as the persona's own rules.
use crate::i18n::{lang, Lang};
use crate::protocol::persona::PersonaTools;
use serde::Deserialize;
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuleState {
    Allow,
    Ask,
    Deny,
}

#[derive(Debug, Clone, Deserialize)]
struct Label {
    en: String,
    es: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ToolRule {
    pub id: String,
    pub rules: Vec<String>,
    label: Label,
}

impl ToolRule {
    pub fn label(&self) -> &str {
        if lang() == Lang::Es { &self.label.es } else { &self.label.en }
    }
}

#[derive(Deserialize)]
struct Catalog {
    rules: Vec<ToolRule>,
}

const SOURCE: &str = include_str!("../../../protocol/examples/tool-rules.json");

pub fn catalog() -> &'static [ToolRule] {
    static C: OnceLock<Vec<ToolRule>> = OnceLock::new();
    C.get_or_init(|| serde_json::from_str::<Catalog>(SOURCE).expect("tool-rules.json is valid").rules)
}

pub fn state_of(tools: &PersonaTools, rule: &ToolRule) -> RuleState {
    if rule.rules.iter().all(|r| tools.allow.contains(r)) {
        RuleState::Allow
    } else if rule.rules.iter().all(|r| tools.deny.contains(r)) {
        RuleState::Deny
    } else {
        RuleState::Ask
    }
}

pub fn set_state(tools: &mut PersonaTools, rule: &ToolRule, state: RuleState) {
    tools.allow.retain(|r| !rule.rules.contains(r));
    tools.deny.retain(|r| !rule.rules.contains(r));
    match state {
        RuleState::Allow => tools.allow.extend(rule.rules.iter().cloned()),
        RuleState::Deny => tools.deny.extend(rule.rules.iter().cloned()),
        RuleState::Ask => {}
    }
}

/// The persona's own rules (not in the catalog), in order, with whether each is denied.
pub fn custom(tools: &PersonaTools) -> Vec<(String, bool)> {
    let known = |r: &String| catalog().iter().any(|c| c.rules.contains(r));
    let allow = tools.allow.iter().filter(|r| !known(r)).map(|r| (r.clone(), false));
    allow.chain(tools.deny.iter().filter(|r| !known(r)).map(|r| (r.clone(), true))).collect()
}

pub fn remove(tools: &mut PersonaTools, rule: &str) {
    tools.allow.retain(|r| r != rule);
    tools.deny.retain(|r| r != rule);
}

/// Adds a rule of the persona's own; false if it is empty or already in a list.
pub fn add(tools: &mut PersonaTools, rule: &str, deny: bool) -> bool {
    let rule = rule.trim();
    if rule.is_empty() || tools.allow.iter().chain(&tools.deny).any(|r| r == rule) {
        return false;
    }
    if deny { tools.deny.push(rule.into()) } else { tools.allow.push(rule.into()) }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kai() -> PersonaTools {
        PersonaTools {
            allow: ["Read", "Grep", "Glob", "mcp__potion__board_get"].map(String::from).to_vec(),
            deny: ["Bash(git push *)", "Bash(rm -rf *)"].map(String::from).to_vec(),
        }
    }
    fn rule(id: &str) -> &'static ToolRule {
        catalog().iter().find(|r| r.id == id).unwrap()
    }

    #[test]
    fn kai_reads_and_cannot_push_or_rm_rf_the_rest_asks() {
        let t = kai();
        assert_eq!(state_of(&t, rule("read")), RuleState::Allow);
        assert_eq!(state_of(&t, rule("git_push")), RuleState::Deny);
        assert_eq!(state_of(&t, rule("rm_rf")), RuleState::Deny);
        assert_eq!(state_of(&t, rule("edit")), RuleState::Ask);
        assert_eq!(custom(&t), vec![("mcp__potion__board_get".to_string(), false)]);
    }

    #[test]
    fn setting_a_state_moves_its_rules_and_custom_rules_are_added_once() {
        let mut t = kai();
        set_state(&mut t, rule("rm_rf"), RuleState::Ask);
        assert!(!t.deny.contains(&"Bash(rm -rf *)".to_string()) && !t.allow.contains(&"Bash(rm -rf *)".to_string()));
        set_state(&mut t, rule("read"), RuleState::Deny);
        assert_eq!(state_of(&t, rule("read")), RuleState::Deny);
        assert!(add(&mut t, " Bash(npm test) ", false));
        assert!(!add(&mut t, "Bash(npm test)", true), "already there");
        assert!(!add(&mut t, "  ", false));
        assert_eq!(custom(&t).last(), Some(&("Bash(npm test)".to_string(), false)));
        remove(&mut t, "mcp__potion__board_get");
        assert!(!t.allow.contains(&"mcp__potion__board_get".to_string()));
    }
}
