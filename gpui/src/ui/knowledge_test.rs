use super::memory::{is_memory_full_error, MemoryHost};
use super::inputs::{read_textarea, write_textarea, KnowledgeInputs, PairingInputs};
use super::settings_harness_test::SettingsData;
use super::settings::{render_settings_area, AppearanceHost, SettingsHost};
use super::settings_knowledge::KnowledgeHost;
use super::settings_pairing::PairingHost;
use super::settings_services::LocalServicesHost;
use super::sidebar_nav::nav_item_ids;
use crate::client::ConnectionState;
use crate::i18n::{fill, tr, Lang};
use crate::protocol::memory::{MemoryProposal, MemoryProposalDecision, MemoryProposalStatus};
use crate::protocol::persona::{PersonaProfile, PersonaSummary, PersonaTools, MEMORY_MAX, USER_MAX};
use crate::state::app_state::{AppState, SettingsSection};
use crate::theme::pref::ThemePref;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    AppContext, Context, IntoElement, Render, TestAppContext, Window, WindowOptions,
};

struct KnowledgeHarness {
    app: SettingsData,
    inputs: KnowledgeInputs,
    pairing: PairingInputs,
    saved_memory: Vec<(String, String)>,
    fail_full_on_approve: bool,
}

impl MemoryHost for KnowledgeHarness {
    fn on_run_reflect(&mut self, _: &mut Context<Self>) {}

    fn on_resolve_proposal(
        &mut self,
        proposal_id: String,
        decision: MemoryProposalDecision,
        cx: &mut Context<Self>,
    ) {
        if decision == MemoryProposalDecision::Approve && self.fail_full_on_approve {
            if let Some(p) = self.app.knowledge.proposals.iter().find(|p| p.id == proposal_id) {
                let pid = p.persona_id.clone();
                let name = self
                    .app
                    .personas
                    .iter()
                    .find(|x| x.id == pid)
                    .map(|x| x.name.clone())
                    .unwrap_or_else(|| pid.clone());
                self.app.knowledge.proposals_error = Some(fill(
                    tr("MEMORY.md of {} is full: trim it above first"),
                    &[&name],
                ));
                self.app.knowledge.expanded = Some(pid);
                cx.notify();
                return;
            }
        }
        self.app.knowledge.remove_proposal(&proposal_id);
        cx.notify();
    }
}

impl AppearanceHost for KnowledgeHarness {
    fn on_set_theme(&mut self, _: ThemePref, _: &mut Context<Self>) {}
    fn on_set_language(&mut self, _: Lang, _: &mut Window, _: &mut Context<Self>) {}
}

impl SettingsHost for KnowledgeHarness {
    fn on_select_settings_section(&mut self, section: SettingsSection, cx: &mut Context<Self>) {
        self.app.section = section;
        cx.notify();
    }
    fn on_close_settings(&mut self, _: &mut Context<Self>) {}
    fn on_edit_persona_page(&mut self, _: String, _: &mut Context<Self>) {}
}

impl KnowledgeHost for KnowledgeHarness {
    fn knowledge_inputs(&self) -> &KnowledgeInputs {
        &self.inputs
    }
    fn on_save_user(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_toggle_persona_memory(&mut self, persona_id: String, window: &mut Window, cx: &mut Context<Self>) {
        if self.app.knowledge.expanded.as_deref() == Some(persona_id.as_str()) {
            self.app.knowledge.expanded = None;
            self.app.knowledge.memory_error = None;
        } else {
            self.app.knowledge.expanded = Some(persona_id.clone());
            self.app.knowledge.memory_error = None;
            if let Some(prof) = self.app.knowledge.profiles.get(&persona_id) {
                write_textarea(&self.inputs.knowledge_memory, prof.memory.clone(), window, cx);
            }
        }
        cx.notify();
    }
    fn on_save_persona_memory(&mut self, persona_id: String, _: &mut Window, cx: &mut Context<Self>) {
        let memory = read_textarea(&self.inputs.knowledge_memory, cx);
        if memory.chars().count() > MEMORY_MAX {
            self.app.knowledge.memory_error = Some(fill(
                tr("MEMORY.md exceeds {} characters. Trim it before saving."),
                &[&MEMORY_MAX.to_string()],
            ));
            cx.notify();
            return;
        }
        self.app.knowledge.memory_error = None;
        if let Some(prof) = self.app.knowledge.profiles.get_mut(&persona_id) {
            prof.memory = memory.clone();
        }
        self.saved_memory.push((persona_id, memory));
        cx.notify();
    }
}

impl crate::ui::settings_nodes::NodesHost for KnowledgeHarness {
    fn on_pair_node(&mut self, _: &mut Context<Self>) {}
    fn on_remove_node(&mut self, _: String, _: &mut Context<Self>) {}
}

impl PairingHost for KnowledgeHarness {
    fn pairing_inputs(&self) -> &PairingInputs {
        &self.pairing
    }
    fn on_refresh_pairing(&mut self, _: &mut Context<Self>) {}
    fn on_pair(&mut self, _: &mut Window, _: &mut Context<Self>) {}
}

impl LocalServicesHost for KnowledgeHarness {
    fn on_check_update(&mut self, _: &mut Context<Self>) {}
    fn on_start_update(&mut self, _: &mut Context<Self>) {}
    fn on_start_hub(&mut self, _: &mut Context<Self>) {}
    fn on_stop_hub(&mut self, _: &mut Context<Self>) {}
    fn on_restart_hub(&mut self, _: &mut Context<Self>) {}
    fn on_control_search(
        &mut self,
        _: crate::protocol::search::SearchControlAction,
        _: &mut Context<Self>,
    ) {
    }
}

impl Render for KnowledgeHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        render_settings_area(self, &self.app.page(), cx).into_any_element()
    }
}

fn persona_summary(id: &str, name: &str) -> PersonaSummary {
    PersonaSummary {
        id: id.into(),
        name: name.into(),
        role: "worker".into(),
        model: "sonnet".into(),
        color: None,
        shape: None,
        effort: None,
        permission_mode: Default::default(),
        runtime: "claude".into(),
        memory_chars: None,
    }
}

fn persona_profile(id: &str, name: &str, memory: &str) -> PersonaProfile {
    PersonaProfile {
        id: id.into(),
        name: name.into(),
        role: "worker".into(),
        runtime: "claude".into(),
        model: "sonnet".into(),
        agent: None,
        effort: None,
        permission_mode: Default::default(),
        tools: PersonaTools::default(),
        max_turns: 60,
        color: None,
        shape: None,
        reflect: true,
        soul: String::new(),
        memory: memory.into(),
    }
}

fn open_knowledge(
    cx: &mut TestAppContext,
    init_fn: impl FnOnce(&mut SettingsData),
) -> (gpui_kit::AnyWindowHandle, gpui_kit::Entity<KnowledgeHarness>) {
    cx.update(gpui_kit::init);
    let app = AppState::new(ConnectionState::NotPaired);
    let mut app = SettingsData::from(app);
    app.section = SettingsSection::Knowledge;
    init_fn(&mut app);
    cx.update(|cx| {
        let tall = WindowOptions {
            window_bounds: Some(gpui_kit::WindowBounds::Windowed(gpui_kit::Bounds::new(
                gpui_kit::point(gpui_kit::px(0.0), gpui_kit::px(0.0)),
                gpui_kit::size(gpui_kit::px(1280.0), gpui_kit::px(2400.0)),
            ))),
            ..Default::default()
        };
        gpui_kit::open_window(tall, cx, move |window, cx| {
            cx.new(|cx| {
                let inputs = KnowledgeInputs::new(window, cx);
                let pairing = PairingInputs::new(window, cx);
                KnowledgeHarness {
                    app,
                    inputs,
                    pairing,
                    saved_memory: Vec::new(),
                    fail_full_on_approve: false,
                }
            })
        })
        .unwrap()
    })
}

fn texts(win: &mut gpui_kit::Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win)
        .into_iter()
        .filter(|t| t.visible())
        .map(|t| t.text().to_string())
        .collect()
}

#[test]
fn settings_sections_and_nav_menu_match_knowledge_contract() {
    let labels: Vec<&str> = SettingsSection::ALL.iter().map(|s| s.label_icon().0).collect();
    assert!(!labels.contains(&"You"));
    assert_eq!(labels[0], "General");
    assert_eq!(labels[1], "Knowledge");
    assert_eq!(SettingsSection::Knowledge.label_icon(), ("Knowledge", "brain"));

    let nav_ids = nav_item_ids();
    assert!(!nav_ids.contains(&"nav_memory"));
    assert!(nav_ids.contains(&"nav_routines"));
    assert!(nav_ids.contains(&"nav_settings"));

    assert!(is_memory_full_error("MEMORY.md is full (max 2200 chars)."));
    assert!(is_memory_full_error("MEMORY_MAX"));
    assert!(!is_memory_full_error("network timeout"));
}

#[gpui_kit::test]
fn knowledge_shows_about_you_personas_and_empty_proposals(cx: &mut TestAppContext) {
    let (w, view) = open_knowledge(cx, |app| {
        app.personas = vec![persona_summary("ada", "Ada"), persona_summary("kai", "Kai")].into();
        app.knowledge
            .profiles
            .insert("kai".into(), persona_profile("kai", "Kai", &"- note\n".repeat(300)));
    });

    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s.to_lowercase().contains("about you")));
        assert!(t.iter().any(|s| s == &format!("0/{USER_MAX}")));
        assert!(t.iter().any(|s| s == "Ada"));
        assert!(t.iter().any(|s| s == "Kai"));
        assert!(t.iter().any(|s| s == "No learnings to review"));
        assert!(win.try_find("settings_nav_Knowledge").is_some());
        assert!(win.try_find("settings_nav_You").is_none());
        assert!(win.try_find("knowledge_persona_ada").is_some());
        assert!(win.try_find("knowledge_persona_kai").is_some());
        assert!(win.try_find("knowledge_usage_kai").is_some());
        assert!(win.try_find("memory_proposals_empty").is_some());
        assert!(win.try_find("memory_reflect_run").is_some());

        // Expand Kai to edit MEMORY.md.
        win.click("knowledge_persona_kai", cx);
        let _ = texts(win, cx);
        assert!(win.try_find("knowledge_save_kai").is_some());
    })
    .unwrap();

    // Exceeding MEMORY_MAX refuses to save and shows an error.
    cx.update_window(w, |_, win, cx| {
        let too_long = "x".repeat(MEMORY_MAX + 5);
        view.update(cx, |v, cx| {
            write_textarea(&v.inputs.knowledge_memory, too_long, win, cx);
            cx.notify();
        });
        let _ = texts(win, cx);
        win.click("knowledge_save_kai", cx);
        let _ = texts(win, cx);
        assert!(win.try_find("knowledge_memory_error").is_some());
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(v.saved_memory.is_empty()));
}

#[gpui_kit::test]
fn knowledge_shows_collapsed_memory_bar_from_persona_summary_without_profile(cx: &mut TestAppContext) {
    let (w, _) = open_knowledge(cx, |app| {
        let mut ada = persona_summary("ada", "Ada");
        ada.memory_chars = Some(900);
        app.personas = vec![ada].into();
    });

    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(win.try_find("knowledge_usage_ada").is_some());
        assert!(t.iter().any(|s| s == &format!("900/{MEMORY_MAX}")), "texts: {t:?}");
        assert!(win.try_find("knowledge_save_ada").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn knowledge_compaction_proposal_warns_and_lists_replaced_lines(cx: &mut TestAppContext) {
    let (w, _) = open_knowledge(cx, |app| {
        app.personas = vec![persona_summary("kai", "Kai")].into();
        app.knowledge.upsert_proposal(MemoryProposal {
            id: "mp-plain".into(),
            persona_id: "kai".into(),
            session_id: "s1".into(),
            line: "- Plain addition".into(),
            reason: "Normal learning".into(),
            status: MemoryProposalStatus::Pending,
            created_at: 1,
            resolved_at: None,
            replaces: Vec::new(),
        });
        app.knowledge.upsert_proposal(MemoryProposal {
            id: "mp-compact".into(),
            persona_id: "kai".into(),
            session_id: "s1".into(),
            line: "- Run cargo test and clippy before pushing".into(),
            reason: "Merge two redundant rules".into(),
            status: MemoryProposalStatus::Pending,
            created_at: 2,
            resolved_at: None,
            replaces: vec!["- Run cargo test".into(), "- Run clippy".into()],
        });
    });

    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(win.try_find("memory_proposal_replaces_mp-plain").is_none());
        assert!(win.try_find("memory_proposal_replaces_mp-compact").is_some());
        assert!(t.iter().any(|s| s == "Replaces 2 lines"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "- Run cargo test"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "- Run clippy"), "texts: {t:?}");
    })
    .unwrap();
}

#[gpui_kit::test]
fn knowledge_shows_pending_proposal_and_expands_persona_when_full(cx: &mut TestAppContext) {
    let (w, view) = open_knowledge(cx, |app| {
        app.personas = vec![persona_summary("kai", "Kai")].into();
        app.knowledge.upsert_proposal(MemoryProposal {
            id: "mp-1".into(),
            persona_id: "kai".into(),
            session_id: "s1".into(),
            line: "- Always run cargo test".into(),
            reason: "Avoid regressions".into(),
            status: MemoryProposalStatus::Pending,
            created_at: 1,
            resolved_at: None,
            replaces: Vec::new(),
        });
    });

    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "- Always run cargo test"));
        assert_eq!(win.find("memory_approve_mp-1").label(), Some("Approve"));
        assert_eq!(win.find("memory_reject_mp-1").label(), Some("Reject"));
    })
    .unwrap();

    view.update(cx, |v, _| v.fail_full_on_approve = true);
    cx.update_window(w, |_, win, cx| {
        win.click("memory_approve_mp-1", cx);
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "MEMORY.md of Kai is full: trim it above first"));
        assert!(win.try_find("memory_proposals_error").is_some());
        assert!(win.try_find("knowledge_save_kai").is_some());
    })
    .unwrap();
}
