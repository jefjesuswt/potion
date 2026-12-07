//! Tests for chat auto-scroll / "Jump to latest" (bug 1) and empty home header (bug 6).
use super::composer::{ComposerHost, ComposerState};
use super::feed::ChatFeedHost;
use super::header::ChatHeaderHost;
use super::model_menu::{ModelMenuHost, ModelPickerState};
use super::new_chat::{NewChatDraft, NewChatHost};
use super::questions::{QuestionCards, QuestionsHost};
use super::render_chat_area;
use super::stick_to_bottom::{is_at_bottom, FeedContentKey, StickToBottom};
use crate::client::ConnectionState;
use crate::protocol::models::{
    PermissionDecision, PermissionMode, SendMode, SessionSettings, SessionState, SessionSummary,
};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::session::UserMessageMode;
use crate::state::app_state::{AppRoute, AppState};
use crate::state::panel_state::RightPanelTab;
use crate::state::transcript::{Transcript, TranscriptItem};
use crate::ui::plan::PlanCardHost;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    point, px, size, AppContext, Bounds, Context, IntoElement, Render, TestAppContext, Window,
    WindowBounds, WindowOptions,
};

struct ScrollHarness {
    session: SessionSummary,
    transcript: Transcript,
    composer: ComposerState,
    chat_scroll: StickToBottom,
}

impl ScrollHarness {
    fn new(items: Vec<TranscriptItem>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self {
            session: SessionSummary {
                node_id: None,
                id: "s-1".into(),
                persona_id: "kai".into(),
                kind: None,
                runtime: None,
                project_dir: "/tmp/p".into(), environment: None,
                title: "Chat".into(),
                state: SessionState::Idle,
                parent_session_id: None, started_by: None,
                preview: None,
                model: "sonnet".into(),
                effort: None,
                permission_mode: PermissionMode::Default,
                created_at: 1,
                updated_at: 1,
            },
            transcript: Transcript { items, last_seq: 1 },
            composer: ComposerState::new(window, cx),
            chat_scroll: StickToBottom::default(),
        }
    }
}

impl ModelMenuHost for ScrollHarness {
    fn model_picker(&self) -> &ModelPickerState { &self.composer.model_picker }
    fn model_picker_mut(&mut self) -> &mut ModelPickerState { &mut self.composer.model_picker }
    fn on_settings_change(&mut self, _: SessionSettings, _: &mut Context<Self>) {}
}
impl ComposerHost for ScrollHarness {
    fn composer(&self) -> &ComposerState { &self.composer }
    fn composer_mut(&mut self) -> &mut ComposerState { &mut self.composer }
    fn on_composer_text_change(&mut self, _: &str, _: &mut Context<Self>) {}
    fn on_send_message(&mut self, _: SendMode, _: &mut Window, _: &mut Context<Self>) {}
    fn on_interrupt_session(&mut self, _: &mut Context<Self>) {}
}
impl crate::ui::permissions::PermissionReplyHost for ScrollHarness {
    fn on_respond_permission(&mut self, _: String, _: PermissionDecision, _: bool, _: &mut Context<Self>) {}
}

impl ChatFeedHost for ScrollHarness {
    fn chat_scroll(&self) -> &StickToBottom { &self.chat_scroll }
    fn on_chat_scroll_up(&mut self, cx: &mut Context<Self>) {
        if self.chat_scroll.on_scroll_up() {
            cx.notify();
        }
    }
    fn on_jump_to_latest(&mut self, cx: &mut Context<Self>) {
        self.chat_scroll.jump_to_latest();
        cx.notify();
    }
    fn is_tool_expanded(&self, _: &str) -> bool { false }
    fn on_toggle_tool(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_interrupt_with_text(&mut self, _: String, _: &mut Context<Self>) {}
}
impl ChatHeaderHost for ScrollHarness {
    fn panel_tab(&self) -> RightPanelTab { RightPanelTab::Closed }
    fn on_toggle_panel_tab(&mut self, _: RightPanelTab, _: &mut Context<Self>) {}
    fn on_stop_session(&mut self, _: String, _: &mut Context<Self>) {}
}
impl PlanCardHost for ScrollHarness {
    fn on_open_plan(&mut self, _: String, _: &mut Context<Self>) {}
}
impl QuestionsHost for ScrollHarness {
    fn on_pick_question_option(&mut self, _: String, _: String, _: String, _: &mut Context<Self>) {}
    fn on_submit_questions(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_open_questions(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
}

impl Render for ScrollHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let key = FeedContentKey::from_feed(Some(&self.transcript), 0, 0);
        self.chat_scroll.sync(Some(&self.session.id), key);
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
            NewChatDraft { local_browse: true, project_dir: None, settings: None, recent_folders: &[] },
            None,
            800.0,
            &[],
            true,
            cx,
        )
    }
}

fn msg(i: usize) -> TranscriptItem {
    TranscriptItem::User {
        key: format!("u-{i}"),
        ts: i as i64,
        text: format!("Message #{i} with enough lines to make the chat feed scroll.\nSecond line {i}."),
        mode: UserMessageMode::Steer,
        from: None,
    }
}

#[test]
fn is_at_bottom_respects_overflow_and_epsilon() {
    assert!(is_at_bottom(0.0, 0.0));
    assert!(is_at_bottom(-400.0, 400.0));
    assert!(is_at_bottom(-395.0, 400.0));
    assert!(!is_at_bottom(-350.0, 400.0));
    assert!(!is_at_bottom(0.0, 400.0));
}

#[test]
fn home_without_session_has_no_active_persona() {
    let mut app = AppState::new(ConnectionState::NotPaired);
    std::rc::Rc::make_mut(&mut app.personas).push(PersonaSummary {
        id: "kai".into(),
        name: "Kai".into(),
        role: "worker".into(),
        model: "sonnet".into(),
        color: None,
        shape: None,
        effort: None,
        permission_mode: Default::default(),
        runtime: "claude".into(),
        memory_chars: None,
    });
    assert_eq!(*app.nav.route(), AppRoute::Chat { session_id: None, persona_id: None });
    assert!(app.active_session().is_none());
    assert!(app.active_persona().is_none());

    app.nav.navigate(AppRoute::Chat { session_id: None, persona_id: Some("kai".into()) });
    assert_eq!(app.active_persona().map(|p| p.name.as_str()), Some("Kai"));
}

#[gpui_kit::test]
fn auto_scrolls_at_bottom_and_shows_jump_to_latest_when_scrolled_up(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let items: Vec<TranscriptItem> = (1..=25).map(msg).collect();
    let (w, view) = cx.update(|cx| {
        let opts = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::new(
                point(px(0.0), px(0.0)),
                size(px(900.0), px(500.0)),
            ))),
            ..Default::default()
        };
        gpui_kit::open_window(opts, cx, move |win, cx| cx.new(|cx| ScrollHarness::new(items, win, cx))).unwrap()
    });

    // Initial render sticks to bottom; Jump to latest is hidden.
    let initial_max = cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("jump_to_latest").is_none());
        let (off, max) = view.read(cx).chat_scroll.handle.pipe_offsets();
        assert!(max > 50.0, "feed should overflow: max={max}");
        assert!(is_at_bottom(off, max), "should start at bottom: off={off}, max={max}");
        max
    }).unwrap();

    // New message arrives while following -> stays at new bottom.
    view.update(cx, |v, cx| {
        v.transcript.items.push(msg(26));
        v.transcript.last_seq = 26;
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        let (off, max) = view.read(cx).chat_scroll.handle.pipe_offsets();
        assert!(max > initial_max, "content should grow: {max} > {initial_max}");
        assert!(is_at_bottom(off, max), "should auto-scroll to new bottom: off={off}, max={max}");
        assert!(win.try_find("jump_to_latest").is_none());
    }).unwrap();

    // User scrolls up -> round Jump to latest appears with its accessible text
    // (no spinner while idle), and a new message does NOT snap back down.
    cx.update_window(w, |_, win, cx| {
        view.read(cx).chat_scroll.handle.set_offset(point(px(0.0), px(-40.0)));
        view.update(cx, |_, cx| cx.notify());
        win.render_frame(cx);
        assert_eq!(win.find("jump_to_latest").label(), Some("Jump to latest"));
        assert!(win.try_find("jump_to_latest_spinner").is_none(), "no spinner while the agent is idle");
    }).unwrap();

    // While the agent works (any busy state: Running, WaitingPermission, Starting)
    // the round button keeps a spinner on top, and clicking it still jumps
    // to the bottom through the overlay.
    for state in [SessionState::Running, SessionState::WaitingPermission, SessionState::Starting] {
        view.update(cx, |v, cx| {
            v.session.state = state;
            cx.notify();
        });
        cx.update_window(w, |_, win, cx| {
            win.render_frame(cx);
            assert_eq!(win.find("jump_to_latest").label(), Some("Jump to latest"));
            assert!(win.try_find("jump_to_latest_spinner").is_some(), "spinner shows while the agent works ({state:?})");
            win.click("jump_to_latest", cx);
            win.render_frame(cx);
            let (off, max) = view.read(cx).chat_scroll.handle.pipe_offsets();
            assert!(is_at_bottom(off, max), "click jumps to bottom through the spinner overlay ({state:?})");
            assert!(win.try_find("jump_to_latest").is_none());
        }).unwrap();
        // Back up for the next busy state.
        cx.update_window(w, |_, win, cx| {
            view.read(cx).chat_scroll.handle.set_offset(point(px(0.0), px(-40.0)));
            view.update(cx, |_, cx| cx.notify());
            win.render_frame(cx);
            assert!(win.try_find("jump_to_latest").is_some());
        }).unwrap();
    }
    view.update(cx, |v, cx| {
        v.session.state = SessionState::Idle;
        cx.notify();
    });

    view.update(cx, |v, cx| {
        v.transcript.items.push(msg(27));
        v.transcript.last_seq = 27;
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        let (off, max) = view.read(cx).chat_scroll.handle.pipe_offsets();
        assert!(!is_at_bottom(off, max), "should not snap back while scrolled up: off={off}, max={max}");
        assert!(win.try_find("jump_to_latest").is_some());

        // Clicking Jump to latest scrolls to bottom and hides the button.
        win.click("jump_to_latest", cx);
        win.render_frame(cx);
        let (off, max) = view.read(cx).chat_scroll.handle.pipe_offsets();
        assert!(is_at_bottom(off, max), "should jump to bottom: off={off}, max={max}");
        assert!(win.try_find("jump_to_latest").is_none());
    }).unwrap();
}

trait OffsetPair {
    fn pipe_offsets(&self) -> (f32, f32);
}
impl OffsetPair for gpui_kit::ScrollHandle {
    fn pipe_offsets(&self) -> (f32, f32) {
        (f32::from(self.offset().y), f32::from(self.max_offset().y))
    }
}

impl NewChatHost for ScrollHarness {
    fn on_select_new_chat_folder(&mut self, _: Option<String>, _: &mut Context<Self>) {}
    fn on_browse_new_chat_folder(&mut self, _: &mut Context<Self>) {}
}
