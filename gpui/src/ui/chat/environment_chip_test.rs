use super::environment_chip::{
    environment_label, should_use_compact_env, EnvironmentLabel,
};
use super::model_menu::{render_composer_footer, ModelMenuHost, ModelPickerState};
use crate::client::ConnectionState;
use crate::protocol::models::{PermissionMode, SessionSettings, SessionState, SessionSummary, Usage};
use crate::protocol::persona::{ModelOption, CLAUDE};
use crate::protocol::session::{SessionEvent, SessionEventEnvelope, TurnOutcome};
use crate::protocol::workspace::WorkspaceChanges;
use crate::protocol::HubMessage;
use crate::state::app_state::AppState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    div, point, px, size, AnyWindowHandle, AppContext, Bounds, Context, Entity, IntoElement,
    ParentElement, Render, Styled, TestAppContext, Window, WindowBounds, WindowOptions,
};

struct FooterHarness {
    settings: SessionSettings,
    models: Vec<ModelOption>,
    picker: ModelPickerState,
    env: EnvironmentLabel,
    footer_width: f32,
}

impl ModelMenuHost for FooterHarness {
    fn model_picker(&self) -> &ModelPickerState {
        &self.picker
    }
    fn model_picker_mut(&mut self) -> &mut ModelPickerState {
        &mut self.picker
    }
    fn on_settings_change(&mut self, next: SessionSettings, cx: &mut Context<Self>) {
        self.settings = next;
        cx.notify();
    }
}

impl Render for FooterHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .flex()
            .flex_col()
            .justify_end()
            .p(px(16.0))
            .child(div().w(px(self.footer_width)).child(render_composer_footer(
                self,
                &self.settings,
                &self.models,
                CLAUDE,
                12_000,
                Some(&self.env),
                self.footer_width,
                true,
                cx,
            )))
    }
}

fn open_footer(
    cx: &mut TestAppContext,
    env: EnvironmentLabel,
    footer_width: f32,
) -> (AnyWindowHandle, Entity<FooterHarness>) {
    cx.update(gpui_kit::init);
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(footer_width.max(400.0) + 64.0), px(200.0)),
        ))),
        ..Default::default()
    };
    cx.update(|cx| {
        gpui_kit::open_window(opts, cx, move |_, cx| {
            cx.new(|cx| FooterHarness {
                settings: SessionSettings {
                    model: "sonnet".into(),
                    effort: None,
                    permission_mode: PermissionMode::Default,
                },
                models: vec![],
                picker: ModelPickerState::new(cx),
                env,
                footer_width,
            })
        })
        .unwrap()
    })
}

fn visible_texts(win: &mut Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win)
        .into_iter()
        .filter(|t| t.visible())
        .map(|t| t.text().to_string())
        .collect()
}

fn changes(dir: &str, is_git: bool, branch: Option<&str>, worktree: Option<bool>) -> WorkspaceChanges {
    WorkspaceChanges {
        project_dir: dir.into(),
        is_git,
        branch: branch.map(String::from),
        worktree,
        chat: None,
        files: vec![],
    }
}

#[test]
fn hub_chat_flag_means_no_environment_even_outside_dot_potion() {
    let mut c = changes("/srv/potion-home/chats", false, None, None);
    c.chat = Some(true);
    let env = environment_label(Some("/srv/potion-home/chats"), Some(&c));
    assert!(env.no_environment);
    assert_eq!(env.folder, "No environment");
}

#[test]
fn environment_label_handles_git_worktree_non_git_no_env_and_compact_width() {
    // State 1: Git repo on main
    let c1 = changes("/home/user/potion", true, Some("main"), Some(false));
    let l1 = environment_label(Some("/home/user/potion"), Some(&c1));
    assert_eq!(l1.folder, "potion");
    assert_eq!(l1.branch.as_deref(), Some("main"));
    assert!(!l1.is_worktree);
    assert!(!l1.no_environment);

    // State 2: Worktree on potion/card-1
    let c2 = changes("/home/user/potion-wt", true, Some("potion/card-1"), Some(true));
    let l2 = environment_label(Some("/home/user/potion-wt"), Some(&c2));
    assert_eq!(l2.folder, "potion-wt");
    assert_eq!(l2.branch.as_deref(), Some("potion/card-1"));
    assert!(l2.is_worktree);

    // State 3: Non-git folder
    let c3 = changes("/tmp/notes", false, None, None);
    let l3 = environment_label(Some("/tmp/notes"), Some(&c3));
    assert_eq!(l3.folder, "notes");
    assert_eq!(l3.branch, None);
    assert!(!l3.is_worktree);

    // State 4: No environment (~/.potion/chats or ~/.potion/chats/s1 or None)
    for dir in [None, Some(""), Some("/home/u/.potion/chats"), Some("/home/u/.potion/chats/s1")] {
        let l4 = environment_label(dir, None);
        assert_eq!(l4.folder, "No environment");
        assert!(l4.no_environment);
        assert_eq!(l4.branch, None);
        assert!(!l4.is_worktree);
    }

    // State 5: Compact threshold
    assert!(!should_use_compact_env(760.0, &l1, 240.0));
    assert!(should_use_compact_env(300.0, &l2, 240.0));
}

#[gpui_kit::test]
fn state_1_git_repo_renders_folder_and_branch_on_left(cx: &mut TestAppContext) {
    let ch = changes("/home/user/potion", true, Some("main"), Some(false));
    let env = environment_label(Some("/home/user/potion"), Some(&ch));
    let (w, _) = open_footer(cx, env, 760.0);

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "potion"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "main"), "texts: {t:?}");
        let folder_b = win.find("env_folder").bounds();
        let branch_b = win.find("env_branch").bounds();
        let model_b = win.find("model_effort_btn").bounds();
        assert!(folder_b.right() <= branch_b.left() + px(1.0));
        assert!(branch_b.right() <= model_b.left());
        assert!(win.try_find("env_worktree").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn state_2_worktree_renders_branch_and_worktree_icon(cx: &mut TestAppContext) {
    let ch = changes("/home/user/potion-wt", true, Some("potion/c7"), Some(true));
    let env = environment_label(Some("/home/user/potion-wt"), Some(&ch));
    let (w, _) = open_footer(cx, env, 760.0);

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "potion-wt"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "potion/c7"), "texts: {t:?}");
        assert!(win.try_find("env_folder").is_some());
        assert!(win.try_find("env_branch").is_some());
        assert!(win.try_find("env_worktree").is_some());
    })
    .unwrap();
}

#[gpui_kit::test]
fn state_3_non_git_folder_renders_only_folder(cx: &mut TestAppContext) {
    let ch = changes("/tmp/scratch", false, None, None);
    let env = environment_label(Some("/tmp/scratch"), Some(&ch));
    let (w, _) = open_footer(cx, env, 760.0);

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "scratch"), "texts: {t:?}");
        assert!(win.try_find("env_folder").is_some());
        assert!(win.try_find("env_branch").is_none());
        assert!(win.try_find("env_worktree").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn state_4_no_environment_renders_muted_label(cx: &mut TestAppContext) {
    let env = environment_label(Some("/home/user/.potion/chats/abc"), None);
    let (w, _) = open_footer(cx, env, 760.0);

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "No environment"), "texts: {t:?}");
        assert!(win.try_find("env_folder").is_some());
        assert!(win.try_find("env_branch").is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn state_5_narrow_footer_shows_icons_only_and_keeps_right_controls_unclipped(cx: &mut TestAppContext) {
    let ch = changes("/home/user/very-long-project-folder", true, Some("potion/feature-branch"), Some(true));
    let env = environment_label(Some("/home/user/very-long-project-folder"), Some(&ch));
    let (w, _) = open_footer(cx, env, 320.0);

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(!t.iter().any(|s| s == "very-long-project-folder"), "folder text should hide in compact mode: {t:?}");
        assert!(!t.iter().any(|s| s == "potion/feature-branch"), "branch text should hide in compact mode: {t:?}");
        assert!(win.try_find("env_folder").is_some());
        assert!(win.try_find("env_branch").is_some());
        assert!(win.try_find("env_worktree").is_some());
        assert!(win.find("model_effort_btn").visible());
        assert!(win.find("permission_mode_btn").visible());
    })
    .unwrap();
}

#[gpui_kit::test]
fn state_6_turn_end_triggers_changes_refresh_and_updates_branch(cx: &mut TestAppContext) {
    // 1. State effect: TurnEnd on active session requests a `session.changes` refresh.
    let mut app = AppState::new(ConnectionState::NotPaired);
    app.set_sessions(vec![SessionSummary {
        node_id: None,
        id: "s1".into(),
        persona_id: "kai".into(),
        kind: None,
        runtime: None,
        project_dir: "/home/user/potion".into(), environment: None,
        title: "Work".into(),
        state: SessionState::Running,
        parent_session_id: None, started_by: None,
        preview: None,
        model: "sonnet".into(),
        effort: None,
        permission_mode: Default::default(),
        created_at: 1,
        updated_at: 2,
    }]);
    let eff = app.apply_hub_message(HubMessage::Event(SessionEventEnvelope {
        seq: Some(2),
        session_id: "s1".into(),
        ts: 10,
        event: SessionEvent::TurnEnd {
            outcome: TurnOutcome::Success,
            num_turns: 1,
            cost_usd: 0.0,
            usage: Usage {
                input_tokens: 100,
                output_tokens: 50,
                cache_read_tokens: 0,
                cache_creation_tokens: 0,
            },
        },
    }));
    assert_eq!(eff.refresh_changes_for.as_deref(), Some("s1"));

    // 2. View updates from `main` to `x` when the refreshed changes arrive.
    let ch1 = changes("/home/user/potion", true, Some("main"), Some(false));
    let (w, view) = open_footer(cx, environment_label(Some("/home/user/potion"), Some(&ch1)), 760.0);
    cx.update_window(w, |_, win, cx| {
        assert!(visible_texts(win, cx).iter().any(|s| s == "main"));
    })
    .unwrap();

    let ch2 = changes("/home/user/potion", true, Some("x"), Some(false));
    view.update(cx, |v, cx| {
        v.env = environment_label(Some("/home/user/potion"), Some(&ch2));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "x"), "texts: {t:?}");
        assert!(!t.iter().any(|s| s == "main"), "old branch should be gone: {t:?}");
    })
    .unwrap();
}
