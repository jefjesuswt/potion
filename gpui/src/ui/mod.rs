pub mod request_card;
pub mod artifacts;
pub mod board;
pub mod chat;
pub mod debate_draft;
pub mod debate_outcome;
pub mod debate_outcome_edit;
pub mod debate_outcome_form;
pub mod debate_outcome_views;
pub mod debate_room;
pub mod debates;
pub mod debates_view;
pub mod env_selector;
#[cfg(test)]
mod env_selector_test;
#[cfg(test)]
mod sidebar_tasks_test;
mod debates_view_actions;
pub mod icons;
pub mod kit;
pub mod mascot;
pub mod markdown;
pub mod memory;
pub mod menu;
pub mod panel;
pub mod permissions;
pub mod inputs;
pub mod persona_change;
pub mod persona_draft;
pub mod playful;
pub mod persona_editor;
pub mod personas;
pub mod personas_evals;
pub mod personas_view;
pub mod plan;
pub mod routine_card;
pub mod routine_draft;
pub mod routine_text;
pub mod routine_time;
#[cfg(test)]
mod routine_text_test;
pub mod routines;
pub mod routines_editor;
pub mod routines_editor_sections;
pub mod routines_runs;
pub mod routines_view;
mod routines_view_actions;
pub mod sessions;
pub mod settings;
pub mod settings_knowledge;
pub mod settings_modal;
pub mod settings_pairing;
pub mod settings_sections;
pub mod settings_view;
mod settings_view_actions;
mod settings_view_knowledge;
mod settings_view_pairing;
mod settings_view_nodes;
pub mod settings_nodes;
pub mod settings_services;
pub mod settings_update;
pub mod shell;
pub mod shell_actions;
pub mod shell_agent_actions;
pub mod shell_update_actions;
pub mod shell_artifact_actions;
pub mod shell_browser_actions;
pub mod shell_features;
pub mod shell_loose_actions;
pub mod shell_panel_actions;
pub mod shell_persona_actions;
pub mod shell_plan_actions;
pub mod shell_question_actions;
pub mod shell_render;
pub mod shell_screen;
pub mod shell_services_actions;
pub mod shell_settings_actions;
pub mod shell_sidebar_actions;
pub mod shell_sync;
pub mod sidebar;
pub mod sidebar_rows;
pub mod sidebar_state;
pub mod sidebar_tasks;
pub mod sidebar_nav;

#[cfg(test)]
mod artifacts_test;
#[cfg(test)]
mod debate_test;
#[cfg(test)]
mod kit_rule_test;
#[cfg(test)]
mod knowledge_test;
#[cfg(test)]
mod mascot_test;
#[cfg(test)]
mod personas_routines_memory_test;
#[cfg(test)]
mod routines_view_test;
#[cfg(test)]
mod scroll_rule_test;
#[cfg(test)]
mod settings_harness_test;
#[cfg(test)]
mod settings_modal_test;
#[cfg(test)]
mod settings_services_test;
#[cfg(test)]
mod shell_test;
