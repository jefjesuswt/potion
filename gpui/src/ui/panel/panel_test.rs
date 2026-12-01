use super::ansi::keystroke_to_ansi;
use super::environment::{render_environment_panel, EnvironmentHost};
use super::terminal::{render_terminal_panel, TerminalHost};
use crate::client::ConnectionState;
use crate::protocol::workspace::{HealthCheck, HealthCheckId, RepoHealth};
use crate::protocol::terminal::{BackgroundTask, TaskOutput, TaskStatus, TerminalInfo};
use crate::state::app_state::AppState;
use crate::state::panel_state::{harden_repo_card_payload, PanelState};
use crate::ui::sidebar::{render_sidebar, SidebarHost};
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    div, AppContext, Context, FocusHandle, IntoElement, Keystroke, Modifiers, ParentElement,
    Render, Styled, TestAppContext, Window, WindowOptions,
};

#[test]
fn maps_keystrokes_to_ansi_sequences() {
    let ks = |k: &str, ctrl: bool| Keystroke {
        modifiers: Modifiers {
            control: ctrl,
            ..Default::default()
        },
        key: k.into(),
        key_char: None,
    };
    assert_eq!(keystroke_to_ansi(&ks("c", true), false).as_deref(), Some("\x03"));
    assert_eq!(keystroke_to_ansi(&ks("escape", false), false).as_deref(), Some("\x1b"));
    assert_eq!(keystroke_to_ansi(&ks("up", false), false).as_deref(), Some("\x1b[A"));
    assert_eq!(keystroke_to_ansi(&ks("up", false), true).as_deref(), Some("\x1bOA"));
    assert_eq!(keystroke_to_ansi(&ks("enter", false), false).as_deref(), Some("\r"));
}

#[test]
fn vt100_handles_backlog_alt_screen_and_harden_card() {
    let mut panel = PanelState::default();
    panel.open_terminal(&TerminalInfo {
        terminal_id: "t1".into(),
        shell: "/bin/zsh".into(),
        backlog: "\u{1b}[32m\u{1b}[0m ready".into(),
    });
    assert!(panel.parser.screen().contents().contains(''));
    panel.feed_output("t1", "\u{1b}[?1049halt");
    assert!(panel.parser.screen().alternate_screen());
    panel.feed_output("t1", "\u{1b}[?1049l");
    assert!(!panel.parser.screen().alternate_screen());
    panel.mark_exit("t1");
    assert!(panel.terminal_ended);

    let incomplete = RepoHealth {
        dir: "/repo".into(),
        stack: vec!["rust".into()],
        checks: vec![
            HealthCheck { id: HealthCheckId::Harness, label: "Harness".into(), ok: true, detail: "ok".into() },
            HealthCheck { id: HealthCheckId::Lint, label: "Lint".into(), ok: false, detail: "missing".into() },
        ],
    };
    let card = harden_repo_card_payload(&incomplete).expect("missing check should build card");
    assert_eq!(card.title, "Harden repo: lint");

    let complete = RepoHealth {
        dir: "/repo".into(),
        stack: vec!["rust".into()],
        checks: vec![HealthCheck { id: HealthCheckId::Harness, label: "Harness".into(), ok: true, detail: "ok".into() }],
    };
    assert!(harden_repo_card_payload(&complete).is_none());
}

struct PanelHarness {
    app: AppState,
    sidebar: crate::ui::sidebar_state::SidebarUi,
    focus: FocusHandle,
    mode: HarnessMode,
}

#[derive(Clone, Copy)]
enum HarnessMode {
    Env,
    Term,
    SidebarTasks,
}

impl EnvironmentHost for PanelHarness {
    fn on_list_folder(&mut self, _: Option<String>, _: &mut Context<Self>) {}
    fn on_clone_github(&mut self, _: String, _: String, _: &mut Context<Self>) {}
    fn on_check_health(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_harden_repo(&mut self, _: RepoHealth, _: &mut Context<Self>) {}
    fn on_open_session_in_dir(&mut self, _: String, _: &mut Context<Self>) {}
}

impl TerminalHost for PanelHarness {
    fn terminal_focus(&self) -> &FocusHandle { &self.focus }
    fn on_terminal_restart(&mut self, _: &mut Context<Self>) {}
    fn on_terminal_input(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_stop_task(&mut self, _: String, _: String, _: &mut Context<Self>) {}
}

impl SidebarHost for PanelHarness {
    fn sidebar_ui(&self) -> &crate::ui::sidebar_state::SidebarUi { &self.sidebar }
    fn on_toggle_persona_expanded(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_plus_btn_down(&mut self, _: gpui_kit::Point<gpui_kit::Pixels>, _: &mut Window, _: &mut Context<Self>) {}
    fn on_close_plus_menu(&mut self, _: Option<gpui_kit::Point<gpui_kit::Pixels>>, _: &mut Context<Self>) {}
    fn on_nav_row_down(&mut self, _: gpui_kit::Point<gpui_kit::Pixels>, _: &mut Window, _: &mut Context<Self>) {}
    fn on_close_nav_menu(&mut self, _: Option<gpui_kit::Point<gpui_kit::Pixels>>, _: &mut Context<Self>) {}
    fn on_edit_persona_from_sidebar(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_new_persona_from_sidebar(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_new_loose_session(&mut self, _: &mut Context<Self>) {}
    fn on_open_loose_sessions(&mut self, _: &mut Context<Self>) {}
    fn on_open_board(&mut self, _: &mut Context<Self>) {}
    fn on_open_personas(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_open_routines(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_open_artifacts(&mut self, _: &mut Context<Self>) {}
    fn on_open_settings(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_open_permissions(&mut self, _: &mut Context<Self>) {}
    fn on_open_settings_at(&mut self, _: crate::state::app_state::SettingsSection, _: &mut Window, _: &mut Context<Self>) {}
    fn on_select_persona(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_select_session(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_new_debate(&mut self, _: &mut Context<Self>) {}
    fn on_select_debate(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_select_task(&mut self, _: String, _: String, _: &mut Context<Self>) {}
}

impl Render for PanelHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div().size_full().flex().flex_col().child(match self.mode {
            HarnessMode::Env => render_environment_panel(&self.app.panel, Some("/repo"), true, cx).into_any_element(),
            HarnessMode::Term => render_terminal_panel(self, &self.app.panel, true, cx).into_any_element(),
            HarnessMode::SidebarTasks => render_sidebar(self, &self.app, cx).into_any_element(),
        })
    }
}

fn painted_texts(cx: &mut TestAppContext, window: gpui_kit::AnyWindowHandle) -> Vec<String> {
    cx.update_window(window, |_, window, cx| {
        window.render_frame(cx);
        gpui_kit::base::test_support::texts(window)
            .into_iter()
            .filter(|t| t.visible())
            .map(|t| t.text().to_string())
            .collect()
    })
    .unwrap()
}

#[gpui_kit::test]
fn repo_health_renders_loading_gaps_and_complete_states(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        let mut app = AppState::new(ConnectionState::NotPaired);
        app.panel.health_loading = true;
        gpui_kit::open_window(WindowOptions::default(), cx, |window, cx| {
            let focus = cx.focus_handle();
            cx.new(|cx| PanelHarness { app, sidebar: crate::ui::sidebar_state::SidebarUi::new(window, cx), focus, mode: HarnessMode::Env })
        })
        .unwrap()
    });
    assert!(painted_texts(cx, window).iter().any(|t| t == "Checking…"));

    view.update(cx, |v, cx| {
        v.app.panel.health_loading = false;
        v.app.panel.repo_health = Some(RepoHealth {
            dir: "/repo".into(),
            stack: vec!["rust".into()],
            checks: vec![
                HealthCheck { id: HealthCheckId::Harness, label: "Harness".into(), ok: true, detail: "ok".into() },
                HealthCheck { id: HealthCheckId::Ci, label: "CI".into(), ok: false, detail: "missing".into() },
            ],
        });
        cx.notify();
    });
    let texts = painted_texts(cx, window);
    assert!(texts.iter().any(|t| t == "1/2"));
    cx.update_window(window, |_, w, _| {
        assert_eq!(w.find("harden_repo_btn").label(), Some("Harden repo"));
    })
    .unwrap();

    view.update(cx, |v, cx| {
        v.app.panel.repo_health = Some(RepoHealth {
            dir: "/repo".into(),
            stack: vec!["rust".into()],
            checks: vec![
                HealthCheck { id: HealthCheckId::Harness, label: "Harness".into(), ok: true, detail: "ok".into() },
                HealthCheck { id: HealthCheckId::Ci, label: "CI".into(), ok: true, detail: "ok".into() },
            ],
        });
        cx.notify();
    });
    let texts2 = painted_texts(cx, window);
    assert!(texts2.iter().any(|t| t == "2/2"));
    cx.update_window(window, |_, w, _| assert!(w.try_find("harden_repo_btn").is_none())).unwrap();
}

#[gpui_kit::test]
fn terminal_and_background_tasks_render_expected_states(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        let mut app = AppState::new(ConnectionState::NotPaired);
        app.panel.open_terminal(&TerminalInfo {
            terminal_id: "t1".into(),
            shell: "/bin/zsh".into(),
            backlog: " ".into(),
        });
        app.panel.upsert_task(BackgroundTask {
            session_id: "s1".into(),
            task_id: "b1".into(),
            description: "sleep 120".into(),
            status: TaskStatus::Running,
            started_at: 1,
            ended_at: None,
        });
        app.panel.selected_task = Some(("s1".into(), "b1".into()));
        app.panel.task_output = Some(TaskOutput { output: "line-1".into(), truncated: false });
        gpui_kit::open_window(WindowOptions::default(), cx, |window, cx| {
            let focus = cx.focus_handle();
            cx.new(|cx| PanelHarness { app, sidebar: crate::ui::sidebar_state::SidebarUi::new(window, cx), focus, mode: HarnessMode::Term })
        })
        .unwrap()
    });
    let texts = painted_texts(cx, window);
    assert!(texts.iter().any(|t| t.contains('')));
    assert!(texts.iter().any(|t| t == "line-1"));

    view.update(cx, |v, cx| {
        v.app.panel.mark_exit("t1");
        cx.notify();
    });
    assert!(painted_texts(cx, window).iter().any(|t| t == "Shell exited."));
    cx.update_window(window, |_, w, _| {
        assert_eq!(w.find("terminal_restart").label(), Some("New shell"));
    })
    .unwrap();

    view.update(cx, |v, cx| {
        v.app.panel.terminal_error = Some("No hub".into());
        cx.notify();
    });
    cx.update_window(window, |_, w, _| {
        assert_eq!(w.find("terminal_restart").label(), Some("Retry"));
    })
    .unwrap();

    view.update(cx, |v, cx| {
        v.mode = HarnessMode::SidebarTasks;
        cx.notify();
    });
    assert!(painted_texts(cx, window).iter().any(|t| t == "Background tasks · 1 running"));
}
