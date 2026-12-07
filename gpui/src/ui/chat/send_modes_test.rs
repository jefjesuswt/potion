//! Headless UI tests for chat send modes (Steer/Queue), queued bubble interrupt, and expandable tool rows.
use super::composer::{ComposerHost, ComposerState};
use super::feed::ChatFeedHost;
use super::header::ChatHeaderHost;
use super::model_menu::{ModelMenuHost, ModelPickerState};
use super::questions::{QuestionCards, QuestionsHost};
use super::render_chat_area;
use super::stick_to_bottom::StickToBottom;
use crate::protocol::models::{
    PermissionDecision, PermissionMode, SendMode, SessionSettings, SessionState, SessionSummary,
};
use crate::protocol::session::UserMessageMode;
use crate::state::panel_state::RightPanelTab;
use crate::state::transcript::{Transcript, TranscriptItem};
use crate::ui::plan::PlanCardHost;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    point, px, size, AnyWindowHandle, AppContext, Bounds, Context, Entity, IntoElement, Render,
    TestAppContext, Window, WindowBounds, WindowOptions,
};
use std::collections::HashSet;

pub(super) struct ChatHarness {
    session: SessionSummary,
    pub(super) transcript: Transcript,
    pub(super) personas: Vec<crate::protocol::persona::PersonaSummary>,
    composer: ComposerState,
    chat_scroll: StickToBottom,
    expanded_tools: HashSet<String>,
    sent: Vec<(String, SendMode)>,
    interrupted_with: Vec<String>,
}

impl ChatHarness {
    fn new(state: SessionState, items: Vec<TranscriptItem>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self {
            session: SessionSummary {
                node_id: None,
                id: "s-1".into(),
                persona_id: "kai".into(),
                kind: None,
                runtime: None,
                project_dir: "/tmp/proj".into(), environment: None,
                title: "Chat".into(),
                state,
                parent_session_id: None, started_by: None,
                preview: None,
                model: "sonnet".into(),
                effort: None,
                permission_mode: PermissionMode::Default,
                created_at: 1,
                updated_at: 1,
            },
            transcript: Transcript { items, last_seq: 1 },
            personas: Vec::new(),
            composer: ComposerState::new(window, cx),
            chat_scroll: StickToBottom::default(),
            expanded_tools: HashSet::new(),
            sent: Vec::new(),
            interrupted_with: Vec::new(),
        }
    }
}

impl ModelMenuHost for ChatHarness {
    fn model_picker(&self) -> &ModelPickerState {
        &self.composer.model_picker
    }
    fn model_picker_mut(&mut self) -> &mut ModelPickerState {
        &mut self.composer.model_picker
    }
    fn on_settings_change(&mut self, _: SessionSettings, _: &mut Context<Self>) {}
}

impl ComposerHost for ChatHarness {
    fn composer(&self) -> &ComposerState {
        &self.composer
    }
    fn composer_mut(&mut self) -> &mut ComposerState {
        &mut self.composer
    }
    fn on_composer_text_change(&mut self, _: &str, _: &mut Context<Self>) {}
    fn on_send_message(&mut self, mode: SendMode, window: &mut Window, cx: &mut Context<Self>) {
        let text = self.composer.text(cx);
        if text.trim().is_empty() {
            return;
        }
        self.composer.clear(window, cx);
        let effective = if self.session.state.is_busy() { mode } else { SendMode::Steer };
        self.sent.push((text, effective));
        cx.notify();
    }
    fn on_interrupt_session(&mut self, _: &mut Context<Self>) {}
}

impl crate::ui::permissions::PermissionReplyHost for ChatHarness {
    fn on_respond_permission(&mut self, _: String, _: PermissionDecision, _: bool, _: &mut Context<Self>) {}
}

impl ChatFeedHost for ChatHarness {
    fn chat_scroll(&self) -> &StickToBottom {
        &self.chat_scroll
    }
    fn on_chat_scroll_up(&mut self, cx: &mut Context<Self>) {
        if self.chat_scroll.on_scroll_up() {
            cx.notify();
        }
    }
    fn on_jump_to_latest(&mut self, cx: &mut Context<Self>) {
        self.chat_scroll.jump_to_latest();
        cx.notify();
    }
    fn is_tool_expanded(&self, tool_use_id: &str) -> bool {
        self.expanded_tools.contains(tool_use_id)
    }
    fn on_toggle_tool(&mut self, tool_use_id: String, cx: &mut Context<Self>) {
        if !self.expanded_tools.remove(&tool_use_id) {
            self.expanded_tools.insert(tool_use_id);
        }
        cx.notify();
    }
    fn on_interrupt_with_text(&mut self, text: String, cx: &mut Context<Self>) {
        self.interrupted_with.push(text);
        cx.notify();
    }
    fn personas(&self) -> &[crate::protocol::persona::PersonaSummary] {
        &self.personas
    }
}

impl ChatHeaderHost for ChatHarness {
    fn panel_tab(&self) -> RightPanelTab {
        RightPanelTab::Closed
    }
    fn on_toggle_panel_tab(&mut self, _: RightPanelTab, _: &mut Context<Self>) {}
    fn on_stop_session(&mut self, _: String, _: &mut Context<Self>) {}
}

impl PlanCardHost for ChatHarness {
    fn on_open_plan(&mut self, _: String, _: &mut Context<Self>) {}
}

impl QuestionsHost for ChatHarness {
    fn on_pick_question_option(&mut self, _: String, _: String, _: String, _: &mut Context<Self>) {}
    fn on_submit_questions(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_open_questions(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
}

impl super::new_chat::NewChatHost for ChatHarness {
    fn on_select_new_chat_folder(&mut self, _: Option<String>, _: &mut Context<Self>) {}
    fn on_browse_new_chat_folder(&mut self, _: &mut Context<Self>) {}
}

impl Render for ChatHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        render_chat_area(
            self,
            Some(&self.session),
            None,
            Some(&self.transcript),
            None,
            &[],
            None,
            None,
            QuestionCards::default(),
            super::new_chat::NewChatDraft::default(),
            None,
            800.0,
            &[],
            true,
            cx,
        )
    }
}

pub(super) fn open(
    cx: &mut TestAppContext,
    state: SessionState,
    items: Vec<TranscriptItem>,
) -> (AnyWindowHandle, Entity<ChatHarness>) {
    cx.update(gpui_kit::init);
    cx.update(|cx| {
        let bounds = Bounds::new(point(px(0.0), px(0.0)), size(px(960.0), px(720.0)));
        let options = WindowOptions { window_bounds: Some(WindowBounds::Windowed(bounds)), ..Default::default() };
        gpui_kit::open_window(options, cx, move |window, cx| {
            cx.new(|cx| ChatHarness::new(state, items, window, cx))
        })
        .expect("open chat test window")
    })
}

pub(super) fn texts(win: &mut Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win)
        .into_iter()
        .filter(|t| t.visible())
        .map(|t| t.text().to_string())
        .collect()
}

#[gpui_kit::test]
fn busy_session_shows_queue_option_and_sends_with_queue_mode(cx: &mut TestAppContext) {
    let queued_item = TranscriptItem::User {
        key: "s:1".into(),
        text: "Next task".into(),
        mode: UserMessageMode::Queue,
        ts: 1,
        from: None,
    };
    let (w, view) = open(cx, SessionState::Running, vec![queued_item]);
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert_eq!(win.find("send_mode_steer").label(), Some("Send now (steer)"));
        assert_eq!(win.find("send_mode_queue").label(), Some("Send when the turn ends"));
        assert!(t.iter().any(|s| s == "Queued"), "missing Queued badge in {t:?}");
        assert_eq!(win.find(("interrupt_queued", 0usize)).label(), Some("Interrupt"));

        win.click("send_mode_queue", cx);
        let input = view.read(cx).composer.input.clone();
        input.update(cx, |s, cx| s.set_value("Wait for turn", win, cx));
        win.render_frame(cx);
        win.click("send_btn", cx);
        win.render_frame(cx);

        // Interrupting the queued bubble forwards its text to interrupt-and-send-now.
        win.click(("interrupt_queued", 0usize), cx);
        win.render_frame(cx);
    })
    .unwrap();

    let (sent, interrupted) = view.read_with(cx, |v, _| (v.sent.clone(), v.interrupted_with.clone()));
    assert_eq!(sent, vec![("Wait for turn".into(), SendMode::Queue)]);
    assert_eq!(interrupted, vec!["Next task".to_string()]);
}

#[gpui_kit::test]
fn idle_session_sends_with_steer(cx: &mut TestAppContext) {
    let (w, view) = open(cx, SessionState::Idle, vec![]);
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("send_mode_queue").is_none(), "queue option must be hidden when idle");
        assert!(win.try_find("send_mode_steer").is_none(), "steer option must be hidden when idle");

        let input = view.read(cx).composer.input.clone();
        input.update(cx, |s, cx| s.set_value("Hello", win, cx));
        win.render_frame(cx);
        win.click("send_btn", cx);
        win.render_frame(cx);
    })
    .unwrap();

    let sent = view.read_with(cx, |v, _| v.sent.clone());
    assert_eq!(sent, vec![("Hello".into(), SendMode::Steer)]);
}

#[gpui_kit::test]
fn tool_row_expands_shows_output_and_collapses_on_click(cx: &mut TestAppContext) {
    let tool = TranscriptItem::Tool {
        tool_use_id: "tu-1".into(),
        name: "Bash".into(),
        summary: "cargo test".into(),
        result: Some("ok".into()),
        is_error: false,
        ts: 1,
        output: Some("test result: ok. 42 passed".into()),
    };
    let (w, view) = open(cx, SessionState::Idle, vec![tool]);
    cx.update_window(w, |_, win, cx| {
        let before = texts(win, cx);
        assert!(before.iter().any(|s| s == "Show result"), "expected Show result in {before:?}");
        assert!(!before.iter().any(|s| s == "Collapse"), "unexpected Collapse before click: {before:?}");
        assert!(!before.iter().any(|s| s == "test result: ok. 42 passed"), "output must be hidden when collapsed");

        win.click("tool_row_tu-1", cx);
        let expanded = texts(win, cx);
        assert!(expanded.iter().any(|s| s == "Collapse"), "expected Collapse after click in {expanded:?}");
        assert!(expanded.iter().any(|s| s == "test result: ok. 42 passed"), "expected tool output in {expanded:?}");
        assert!(!expanded.iter().any(|s| s == "Show result"), "Show result must hide when expanded");

        win.click("tool_row_tu-1", cx);
        let collapsed = texts(win, cx);
        assert!(collapsed.iter().any(|s| s == "Show result"), "expected Show result after second click in {collapsed:?}");
        assert!(!collapsed.iter().any(|s| s == "Collapse"), "Collapse must hide after second click");
        assert!(!collapsed.iter().any(|s| s == "test result: ok. 42 passed"), "output must hide after second click");
    })
    .unwrap();

    assert!(view.read_with(cx, |v, _| v.expanded_tools.is_empty()));
}

#[gpui_kit::test]
fn tool_group_collapses_expands_and_shows_running(cx: &mut TestAppContext) {
    let running = TranscriptItem::Tool {
        tool_use_id: "tu-3".into(),
        name: "Bash".into(),
        summary: "cargo build".into(),
        result: None,
        is_error: false,
        ts: 3,
        output: None,
    };
    let done = |id: &str, summary: &str| TranscriptItem::Tool {
        tool_use_id: id.into(),
        name: "Bash".into(),
        summary: summary.into(),
        result: Some("ok".into()),
        is_error: false,
        ts: 1,
        output: Some(format!("out {id}")),
    };
    let items = vec![done("tu-1", "cargo test"), done("tu-2", "cargo lint"), running];
    let (w, _view) = open(cx, SessionState::Idle, items);
    cx.update_window(w, |_, win, cx| {
        // Tres Bash seguidos: un solo grupo plegado, sin filas sueltas.
        let before = texts(win, cx);
        assert!(before.iter().any(|s| s == "Bash · 3 calls"), "expected collapsed group in {before:?}");
        assert!(!before.iter().any(|s| s == "out tu-1"), "child output must hide while collapsed");
        assert!(win.try_find("tool_row_tu-1").is_none(), "child rows must hide while collapsed");
        assert!(before.iter().any(|s| s == "running"), "running group shows its badge in {before:?}");

        win.click("tool_group_tu-1", cx);
        let expanded = texts(win, cx);
        assert!(expanded.iter().any(|s| s == "Collapse"), "expected Collapse after expanding in {expanded:?}");
        assert!(win.try_find("tool_row_tu-1").is_some(), "expected first child row in {expanded:?}");
        assert!(!expanded.iter().any(|s| s == "out tu-1"), "child output stays collapsed until its row opens");
        win.click("tool_row_tu-1", cx);
        let child_open = texts(win, cx);
        assert!(child_open.iter().any(|s| s == "out tu-1"), "expected first child output in {child_open:?}");
        win.click("tool_row_tu-1", cx);
        win.render_frame(cx);

        win.click("tool_group_tu-1", cx);
        let collapsed = texts(win, cx);
        assert!(!collapsed.iter().any(|s| s == "out tu-1"), "output must hide after collapsing");
        assert!(win.try_find("tool_group_tu-1").is_some());
    })
    .unwrap();
}

#[gpui_kit::test]
fn tool_rows_show_kind_icon_and_never_raw_json(cx: &mut TestAppContext) {
    // MCP + Task no se agrupan (distinto tipo): filas sueltas con icono y resumen legible.
    let mcp = TranscriptItem::Tool {
        tool_use_id: "tu-m".into(),
        name: "mcp__potion__board_get".into(),
        summary: "{\"projectDir\": \"/tmp/p\", \"limit\": 5}".into(),
        result: Some("ok".into()),
        is_error: false,
        ts: 1,
        output: Some("[]".into()),
    };
    let task = TranscriptItem::Tool {
        tool_use_id: "tu-t".into(),
        name: "Task".into(),
        summary: "Task · agents".into(),
        result: Some("ok".into()),
        is_error: false,
        ts: 2,
        output: Some("done".into()),
    };
    let (w, _view) = open(cx, SessionState::Idle, vec![mcp, task]);
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(!t.iter().any(|s| s.contains('{')), "no JSON crudo en las filas: {t:?}");
        assert!(t.iter().any(|s| s == "projectDir: /tmp/p, limit: 5"), "resumen legible del MCP en {t:?}");
        assert!(win.try_find("tool_icon_tu-m").is_some(), "icono del MCP en {t:?}");
        assert!(win.try_find("tool_icon_tu-t").is_some(), "icono del Task en {t:?}");
    })
    .unwrap();
}

#[gpui_kit::test]
fn a_queued_message_stops_being_queued_once_a_turn_ends_after_it(cx: &mut TestAppContext) {
    // Seen in a real session: the answer arrived but the bubble still said "Queued".
    let items = vec![
        TranscriptItem::User { key: "s:1".into(), text: "2+2?".into(), mode: UserMessageMode::Queue, ts: 1, from: None },
        TranscriptItem::TurnEnded { key: "t:1".into(), outcome: crate::protocol::session::TurnOutcome::Success, cost_usd: 0.0, ts: 2, context_tokens: 0 },
    ];
    let (w, _view) = open(cx, SessionState::Idle, items);
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(!t.iter().any(|s| s == "Queued"), "a delivered message must not say Queued: {t:?}");
        assert!(win.try_find(("interrupt_queued", 0usize)).is_none());
    })
    .unwrap();
}

#[gpui_kit::test]
fn queued_session_shows_bubble_and_disables_composer(cx: &mut TestAppContext) {
    let first_msg = TranscriptItem::User {
        key: "s:1".into(),
        text: "First queued message".into(),
        mode: UserMessageMode::Queue,
        ts: 1,
        from: None,
    };
    let (w, view) = open(cx, SessionState::Queued, vec![first_msg]);
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(t.iter().any(|s| s == "First queued message"), "user bubble must be visible: {t:?}");
        assert!(t.iter().any(|s| s == "Queued"), "Queued chip must be visible: {t:?}");
        assert!(
            t.iter().any(|s| s == "Starts when a slot frees up"),
            "slot hint must be visible: {t:?}"
        );
        assert!(win.try_find("composer_queued_notice").is_some());
        assert!(win.try_find("interrupt_btn").is_none(), "no interrupt button for queued session");
        assert!(win.try_find(("interrupt_queued", 0usize)).is_none(), "no interrupt pill on bubble while queued");
        assert!(win.try_find("chat_thinking_row").is_none(), "queued session must not show thinking row");
        // Clicking send while queued must not send anything.
        let input = view.read(cx).composer.input.clone();
        input.update(cx, |s, cx| s.set_value("Another message", win, cx));
        win.render_frame(cx);
        win.click("send_btn", cx);
        win.render_frame(cx);
    })
    .unwrap();
    assert!(view.read_with(cx, |v, _| v.sent.is_empty()));
}
