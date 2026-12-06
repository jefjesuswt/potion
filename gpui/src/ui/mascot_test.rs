use super::mascot::{
    animated_mascot, animated_persona_mascot, mascot_avatar, mascot_fill, test_clock_stats,
    test_reset_window_clock, MascotLook, MascotState,
};
use super::shell::ShellView;
use super::sidebar::SidebarHost;
use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, HubConnection, HubSocket};
use crate::protocol::models::{SessionState, SessionSummary, Usage};
use crate::protocol::persona::PersonaSummary;
use crate::protocol::session::{SessionEvent, SessionEventEnvelope, UserMessageMode};
use crate::protocol::HubMessage;
use crate::state::app_state::SettingsSection;
use crate::state::session_activity::WorkKind;
use crate::stores::InMemorySeqStore;
use gpui_kit::test::{TestQueryExt, TestWindowExt};
use gpui_kit::{
    div, point, px, size, AppContext, Bounds, Context, InteractiveElement, IntoElement,
    ParentElement, Render, SharedString, StatefulInteractiveElement, Styled, TestAppContext,
    Window, WindowBounds, WindowOptions,
};
use std::sync::Arc;
use std::time::Duration;

struct IdleSocket;
impl HubSocket for IdleSocket {
    fn connect(&self, _url: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(std::future::pending())
    }
}

struct AllStatesHarness;

impl Render for AllStatesHarness {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let look = MascotLook::of(None);
        div()
            .flex()
            .flex_wrap()
            .gap(px(8.0))
            .children(MascotState::ALL.into_iter().enumerate().map(|(i, state)| {
                let slug = format!("p{i}");
                animated_mascot(format!("all_{i}"), &slug, &look, 36.0, true, state)
            }))
            .child(mascot_avatar(Some("teal"), 24.0, true, Some(SessionState::Running)))
    }
}

struct StoppedOnlyHarness;

impl Render for StoppedOnlyHarness {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let look = MascotLook::of(None);
        div().child(animated_mascot("stopped_1".into(), "ada", &look, 36.0, true, MascotState::Stopped))
    }
}

struct OffscreenScrollHarness;

impl Render for OffscreenScrollHarness {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let look = MascotLook::of(None);
        div()
            .id("clip_box")
            .w(px(200.0))
            .h(px(100.0))
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .child(div().h(px(600.0)).flex_none())
            .child(animated_mascot("offscreen_1".into(), "kai", &look, 36.0, true, MascotState::Idle))
    }
}

fn persona(id: &str, name: &str, role: &str) -> PersonaSummary {
    PersonaSummary {
        id: id.into(),
        name: name.into(),
        role: role.into(),
        model: "sonnet".into(),
        color: Some("teal".into()),
        shape: Some("flask".into()),
        effort: None,
        permission_mode: Default::default(),
        runtime: "claude".into(),
        memory_chars: None,
    }
}

fn session(id: &str, persona_id: &str, state: SessionState) -> SessionSummary {
    SessionSummary {
        node_id: None,
        id: id.into(),
        persona_id: persona_id.into(),
        project_dir: "/tmp/proj".into(), environment: None,
        title: "Test chat".into(),
        state,
        parent_session_id: None, started_by: None,
        kind: None,
        runtime: None,
        preview: None,
        model: "sonnet".into(),
        effort: None,
        permission_mode: Default::default(),
        created_at: 1_000,
        updated_at: 2_000,
    }
}

#[test]
fn mascot_fill_differs_between_ink_dark_and_light() {
    assert_ne!(mascot_fill(None, true), mascot_fill(None, false));
    assert_eq!(mascot_fill(Some("teal"), true), mascot_fill(Some("teal"), false));
}

#[gpui_kit::test]
fn every_mascot_state_renders_and_exposes_activity_test_tags(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(800.0), px(600.0)),
        ))),
        ..Default::default()
    };
    let (w, _) = cx.update(|cx| {
        gpui_kit::open_window(opts, cx, |_, cx| cx.new(|_| AllStatesHarness)).unwrap()
    });
    cx.update_window(w, |_, win, cx| {
        // Warm initial frame (e.g. static SVG img decode) before checking the shared mascot clock.
        win.render_frame(cx);
        let _ = win.simulate_next_frame(cx);
        test_reset_window_clock(win);
        win.render_frame(cx);
        for (i, state) in MascotState::ALL.into_iter().enumerate() {
            let tag = format!("mascot_p{i}");
            let node = win.find(SharedString::from(tag.clone()));
            assert!(node.visible(), "{tag} should be visible");
            assert_eq!(node.value(), Some(state.activity_tag()), "{tag} value mismatch");
        }
        // Single shared clock schedules 1 frame callback for all 13 animated mascots (14 total minus Stopped).
        let (scheduled, visible_animated, count) = test_clock_stats(win);
        assert!(scheduled, "window clock scheduled a frame");
        assert_eq!(visible_animated, MascotState::ALL.len() - 1);
        assert_eq!(count, MascotState::ALL.len());
        // Simulating the next frame runs exactly 1 callback (one shared clock per window).
        assert_eq!(win.simulate_next_frame(cx), 1);
    })
    .unwrap();
}

#[gpui_kit::test]
fn stopped_and_offscreen_mascots_request_zero_animation_frames(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let make_opts = || WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(400.0), px(300.0)),
        ))),
        ..Default::default()
    };
    let (w_stop, _) = cx.update(|cx| {
        gpui_kit::open_window(make_opts(), cx, |_, cx| cx.new(|_| StoppedOnlyHarness)).unwrap()
    });
    cx.update_window(w_stop, |_, win, cx| {
        test_reset_window_clock(win);
        win.render_frame(cx);
        let (scheduled, visible_animated, _) = test_clock_stats(win);
        assert!(!scheduled, "Stopped mascot must not schedule animation frames");
        assert_eq!(visible_animated, 0);
        assert_eq!(win.simulate_next_frame(cx), 0);
    })
    .unwrap();

    let (w_off, _) = cx.update(|cx| {
        gpui_kit::open_window(make_opts(), cx, |_, cx| cx.new(|_| OffscreenScrollHarness)).unwrap()
    });
    cx.update_window(w_off, |_, win, cx| {
        test_reset_window_clock(win);
        win.render_frame(cx);
        let (scheduled, visible_animated, _) = test_clock_stats(win);
        assert!(!scheduled, "Off-screen mascot must not schedule animation frames");
        assert_eq!(visible_animated, 0);
        assert_eq!(win.simulate_next_frame(cx), 0);
    })
    .unwrap();
}

#[gpui_kit::test]
fn shell_connects_sidebar_header_thinking_row_and_reduce_motion_toggle(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let client = HubClient::new(
        Arc::new(IdleSocket),
        None,
        Arc::new(InMemorySeqStore::new(None)),
        Backoff { base_ms: 5_000, max_ms: 5_000 },
        Duration::from_secs(5),
    );
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(1280.0), px(820.0)),
        ))),
        ..Default::default()
    };
    let (w, view) = cx.update(|cx| {
        gpui_kit::open_window(opts, cx, move |win, cx| cx.new(|cx| ShellView::new(client, win, cx)))
            .unwrap()
    });

    // Populate a persona with a Running session and expand it in the sidebar.
    view.update(cx, |v, cx| {
        v.state.personas = vec![persona("ada", "Ada", "coordinador"), persona("kai", "Kai", "worker")].into();
        v.state.set_sessions(vec![session("s1", "ada", SessionState::Running)]);
        v.state.nav.open_session("s1".into());
        v.sidebar.expanded.insert("ada".into());
        v.state.apply_hub_message(HubMessage::Event(SessionEventEnvelope {
            seq: Some(1),
            session_id: "s1".into(),
            ts: 1_000,
            event: SessionEvent::UserMessage { text: "Check files".into(), mode: UserMessageMode::Steer, from: None },
        }));
        cx.notify();
    });

    // State 2: Thinking appears in sidebar persona row, sidebar session row, chat header, and "Ada is thinking…".
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.find("chat_thinking_row").visible());
        let activities: Vec<Option<String>> = win
            .elements()
            .into_iter()
            .filter(|e| e.path().last().map(ToString::to_string).as_deref() == Some("mascot_activity"))
            .map(|e| e.value().map(str::to_owned))
            .collect();
        let thinking_count = activities.iter().filter(|v| v.as_deref() == Some("thinking")).count();
        assert!(thinking_count >= 4, "expected thinking on persona+session+header+row, got {activities:?}");
        assert!(activities.iter().any(|v| v.as_deref() == Some("idle")), "Kai stays idle: {activities:?}");
    })
    .unwrap();

    // State 3: TextDelta switches to Writing and hides the "thinking…" row.
    view.update(cx, |v, cx| {
        v.state.apply_hub_message(HubMessage::Event(SessionEventEnvelope {
            seq: Some(2),
            session_id: "s1".into(),
            ts: 1_500,
            event: SessionEvent::TextDelta { message_id: "m1".into(), delta: "Reading...".into() },
        }));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("chat_thinking_row").is_none());
        let has_writing = win.elements().into_iter().any(|e| {
            e.path().last().map(ToString::to_string).as_deref() == Some("mascot_activity")
                && e.value() == Some("writing")
        });
        assert!(has_writing, "expected mascot_activity = writing");
    })
    .unwrap();

    // State 4: ToolUse(Read) switches to working:reading.
    view.update(cx, |v, cx| {
        v.state.apply_hub_message(HubMessage::Event(SessionEventEnvelope {
            seq: Some(3),
            session_id: "s1".into(),
            ts: 2_000,
            event: SessionEvent::ToolUse {
                tool_use_id: "t1".into(),
                name: "Read".into(),
                summary: "README.md".into(),
                input: None,
            },
        }));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        let has_reading = win.elements().into_iter().any(|e| {
            e.path().last().map(ToString::to_string).as_deref() == Some("mascot_activity")
                && e.value() == Some(MascotState::Working(WorkKind::Reading).activity_tag())
        });
        assert!(has_reading, "expected mascot_activity = working:reading");
    })
    .unwrap();

    // State 5: TurnEnd(Success) switches to Done.
    view.update(cx, |v, cx| {
        v.state.apply_hub_message(HubMessage::Event(SessionEventEnvelope {
            seq: Some(4),
            session_id: "s1".into(),
            ts: 2_500,
            event: SessionEvent::TurnEnd {
                outcome: crate::protocol::session::TurnOutcome::Success,
                num_turns: 1,
                cost_usd: 0.01,
                usage: Usage { input_tokens: 10, output_tokens: 5, cache_read_tokens: 0, cache_creation_tokens: 0 },
            },
        }));
        v.state.apply_hub_message(HubMessage::Status {
            session_id: "s1".into(),
            state: SessionState::Idle,
            title: None,
            settings: None,
        });
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        let has_done = win.elements().into_iter().any(|e| {
            e.path().last().map(ToString::to_string).as_deref() == Some("mascot_activity")
                && e.value() == Some("done")
        });
        assert!(has_done, "expected mascot_activity = done right after turn_end");
    })
    .unwrap();

    // State 7: Settings -> General -> Reduce motion toggle updates GPUI reduce_motion.
    cx.update_window(w, |_, win, cx| {
        view.update(cx, |v, cx| SidebarHost::on_open_settings_at(v, SettingsSection::General, win, cx));
        win.render_frame(cx);
        let toggle = win.find("reduce_motion_toggle");
        assert!(toggle.visible());
        assert_eq!(toggle.checked(), Some(false));
        win.click("reduce_motion_toggle", cx);
        win.render_frame(cx);
        assert!(cx.reduce_motion(), "toggling reduce_motion_toggle sets cx.reduce_motion()");
        assert_eq!(win.find("reduce_motion_toggle").checked(), Some(true));
        // Clean up thread-local test preference.
        win.click("reduce_motion_toggle", cx);
        win.render_frame(cx);
        assert!(!cx.reduce_motion());
    })
    .unwrap();

    // Keep animated_persona_mascot exercised directly as well.
    let _ = animated_persona_mascot("direct".into(), &persona("rex", "Rex", "revisor"), 24.0, false, MascotState::Idle);
}
