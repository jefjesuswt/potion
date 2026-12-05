//! Edits the persona editor makes without a text field: chips, shape and colour, the model list.
//! Pure, so the shell and the test harness apply them the same way.
use crate::protocol::models::{EffortLevel, PermissionMode};
use crate::protocol::persona::ModelOption;
use crate::state::persona_editor_state::PersonaEditorState;
use crate::state::tool_rules::{self, RuleState};

#[derive(Debug, Clone, PartialEq)]
pub enum PersonaChange {
    Role(String),
    Runtime(String),
    Model(String),
    Effort(Option<EffortLevel>),
    Mode(PermissionMode),
    Shape(String),
    Color(String),
    ColorTab(bool),
    ToggleModelList,
    Close,
    /// A usual rule to Allow / Ask / Deny (docs/features/permisos-persona.md), by catalog id.
    ToolRule(String, RuleState),
    /// A rule of the persona's own: add (to deny if true) or remove.
    AddToolRule(String, bool),
    RemoveToolRule(String),
}

/// The roles in `roles/` that the app offers (Compose `PersonaRoles`).
pub const ROLES: [&str; 4] = ["coordinador", "worker", "verificador", "revisor"];

pub fn apply(state: &mut PersonaEditorState, change: PersonaChange, models: &[ModelOption]) {
    match change {
        PersonaChange::ColorTab(on) => state.color_tab = on,
        PersonaChange::ToggleModelList => state.models_open = !state.models_open,
        PersonaChange::Close => {
            state.editing = None;
            state.creating = false;
            state.models_open = false;
        }
        change => {
            let Some(p) = state.editing.as_mut() else { return };
            match change {
                PersonaChange::Role(r) => p.role = r,
                // A new runtime has its own models, efforts and agents.
                PersonaChange::Runtime(r) if r != p.runtime => {
                    p.model = models.iter().find(|m| m.runtime == r).map(|m| m.value.clone()).unwrap_or_else(|| p.model.clone());
                    p.runtime = r;
                    p.effort = None;
                    p.agent = None;
                }
                PersonaChange::Model(m) => {
                    p.model = m;
                    p.effort = None;
                    state.models_open = false;
                }
                PersonaChange::Effort(e) => p.effort = e,
                PersonaChange::Mode(m) => p.permission_mode = m,
                PersonaChange::Shape(s) => p.shape = Some(s),
                PersonaChange::Color(c) => p.color = Some(c),
                PersonaChange::ToolRule(id, st) => {
                    if let Some(rule) = tool_rules::catalog().iter().find(|r| r.id == id) {
                        tool_rules::set_state(&mut p.tools, rule, st);
                    }
                }
                PersonaChange::AddToolRule(rule, deny) => drop(tool_rules::add(&mut p.tools, &rule, deny)),
                PersonaChange::RemoveToolRule(rule) => tool_rules::remove(&mut p.tools, &rule),
                _ => {}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::persona::PersonaProfile;

    fn model(value: &str, runtime: &str) -> ModelOption {
        ModelOption { value: value.into(), display_name: value.into(), efforts: vec![], runtime: runtime.into() }
    }

    #[test]
    fn switching_runtime_picks_its_first_model_and_clears_effort_and_agent() {
        let mut s = PersonaEditorState::default();
        s.editing = Some(PersonaProfile {
            runtime: "claude".into(), model: "opus".into(), effort: Some(EffortLevel::High), agent: Some("build".into()),
            ..serde_json::from_str(r#"{"id":"kai","name":"Kai","role":"worker","model":"opus"}"#).unwrap()
        });
        let models = [model("opus", "claude"), model("opencode/glm", "opencode")];
        apply(&mut s, PersonaChange::Runtime("opencode".into()), &models);
        let p = s.editing.as_ref().unwrap();
        assert_eq!((p.runtime.as_str(), p.model.as_str(), p.effort, p.agent.as_deref()), ("opencode", "opencode/glm", None, None));
        apply(&mut s, PersonaChange::ToggleModelList, &models);
        apply(&mut s, PersonaChange::Model("x".into()), &models);
        assert!(!s.models_open, "picking a model closes the list");
        apply(&mut s, PersonaChange::Close, &models);
        assert!(s.editing.is_none());
    }
}
