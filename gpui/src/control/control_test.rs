use super::format::format_human;
use super::handler::{handle_command, handle_line_async};
use super::protocol::{
    bounds_center, check_clickable, check_visible, closest_visible_ids, parse_command,
    resolve_element, wait_satisfied, ControlCommand, ControlResponse, ElementBounds, ElementNode,
    WaitState, DEFAULT_WAIT_TIMEOUT_MS,
};
use super::server::ControlServer;
use gpui_kit::component::button::Button;
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::base::Disableable;
use gpui_kit::{
    div, point, px, size, AppContext, Bounds, Context, Entity, InteractiveElement, IntoElement,
    ParentElement, Render, ScrollDelta, StatefulInteractiveElement, Styled, TestAppContext,
    TestSupportExt, Window, WindowBounds, WindowOptions,
};
use std::io::{BufRead, BufReader, Write};
use std::time::{Duration, Instant};
use tempfile::tempdir;

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
#[cfg(unix)]
use std::os::unix::net::UnixStream;

fn node(id: &str, path: &[&str], visible: bool, disabled: Option<bool>) -> ElementNode {
    ElementNode {
        id: id.into(),
        path: path.iter().map(|s| (*s).to_string()).collect(),
        label: Some(format!("Label {id}")),
        role: Some("Button".into()),
        bounds: ElementBounds { x: 10.0, y: 20.0, w: 100.0, h: 40.0 },
        visible,
        value: None,
        checked: None,
        selected: None,
        expanded: None,
        disabled,
        focused: None,
    }
}

#[test]
fn parses_all_commands_and_rejects_invalid_json() {
    assert_eq!(parse_command(r#"{"cmd":"ping"}"#).unwrap(), ControlCommand::Ping);
    assert_eq!(
        parse_command(r#"{"cmd":"tree"}"#).unwrap(),
        ControlCommand::Tree { visible_only: false }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"tree","visible_only":true}"#).unwrap(),
        ControlCommand::Tree { visible_only: true }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"click","id":"sidebar_plus","index":2}"#).unwrap(),
        ControlCommand::Click { id: "sidebar_plus".into(), index: Some(2) }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"hover","id":"tip"}"#).unwrap(),
        ControlCommand::Hover { id: "tip".into(), index: None }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"type","text":"hola"}"#).unwrap(),
        ControlCommand::Type { text: "hola".into() }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"key","keys":"ctrl-a"}"#).unwrap(),
        ControlCommand::Key { keys: "ctrl-a".into() }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"scroll","id":"feed","dy":-120.5}"#).unwrap(),
        ControlCommand::Scroll { id: "feed".into(), dy: -120.5, index: None }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"wait","id":"board_title"}"#).unwrap(),
        ControlCommand::Wait {
            id: "board_title".into(),
            state: WaitState::Visible,
            timeout_ms: DEFAULT_WAIT_TIMEOUT_MS,
        }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"wait","id":"x","state":"absent","timeout_ms":500}"#).unwrap(),
        ControlCommand::Wait { id: "x".into(), state: WaitState::Absent, timeout_ms: 500 }
    );
    assert_eq!(
        parse_command(r#"{"cmd":"text","id":"status"}"#).unwrap(),
        ControlCommand::Text { id: "status".into(), index: None }
    );

    assert!(parse_command("   ").unwrap_err().contains("Empty request"));
    assert!(parse_command("{not json").unwrap_err().contains("Invalid command JSON"));
    assert!(parse_command(r#"{"cmd":"nope"}"#).unwrap_err().contains("Invalid command JSON"));
}

#[test]
fn computes_bounds_center_and_validates_visibility_and_disabled() {
    let b = ElementBounds { x: 10.0, y: 20.0, w: 100.0, h: 40.0 };
    assert_eq!(bounds_center(&b), (60.0, 40.0));

    let ok_el = node("ok_btn", &["root", "ok_btn"], true, None);
    assert_eq!(check_clickable(&ok_el).unwrap(), (60.0, 40.0));

    let disabled_el = node("lock_btn", &["root", "lock_btn"], true, Some(true));
    let err = check_clickable(&disabled_el).unwrap_err();
    assert!(err.contains("disabled"), "got: {err}");

    let hidden_el = node("off_btn", &["root", "off_btn"], false, None);
    let err = check_visible(&hidden_el).unwrap_err();
    assert!(err.contains("not visible"), "got: {err}");

    let mut zero_el = node("zero_btn", &["root", "zero_btn"], true, None);
    zero_el.bounds.w = 0.0;
    assert!(check_visible(&zero_el).unwrap_err().contains("not visible"));
}

#[test]
fn resolves_unique_missing_and_ambiguous_ids_with_helpful_errors() {
    let elements = vec![
        node("sidebar_plus", &["root", "sidebar", "sidebar_plus"], true, None),
        node("sidebar_menu", &["root", "sidebar", "sidebar_menu"], true, None),
        node("hidden_item", &["root", "hidden_item"], false, None),
        node("row", &["root", "col_a", "row"], true, None),
        node("row", &["root", "col_b", "row"], true, None),
    ];

    assert_eq!(resolve_element(&elements, "sidebar_plus", None).unwrap().id, "sidebar_plus");
    assert_eq!(resolve_element(&elements, "sidebar_plus", Some(0)).unwrap().id, "sidebar_plus");
    assert!(resolve_element(&elements, "sidebar_plus", Some(1)).unwrap_err().contains("out of range"));

    // Missing id lists closest visible ids (never hidden ones).
    let missing_err = resolve_element(&elements, "sidebar_plu", None).unwrap_err();
    assert!(missing_err.contains("sidebar_plus"), "got: {missing_err}");
    assert!(!missing_err.contains("hidden_item"), "got: {missing_err}");

    let closest = closest_visible_ids(&elements, "sidebar_plu", 2);
    assert_eq!(closest[0], "sidebar_plus");

    // Ambiguous id lists indexed paths; passing index selects the matching entry.
    let ambig_err = resolve_element(&elements, "row", None).unwrap_err();
    assert!(ambig_err.contains("ambiguous"), "got: {ambig_err}");
    assert!(ambig_err.contains("[0] root/col_a/row"), "got: {ambig_err}");
    assert!(ambig_err.contains("[1] root/col_b/row"), "got: {ambig_err}");
    assert!(ambig_err.contains("--index"), "got: {ambig_err}");

    let second = resolve_element(&elements, "row", Some(1)).unwrap();
    assert_eq!(second.path, vec!["root", "col_b", "row"]);
    assert!(resolve_element(&elements, "row", Some(2)).unwrap_err().contains("out of range"));
}

#[test]
fn wait_conditions_and_human_formatting() {
    let elements = vec![
        node("vis", &["vis"], true, None),
        node("hid", &["hid"], false, None),
    ];
    assert!(wait_satisfied(&elements, "vis", WaitState::Present));
    assert!(wait_satisfied(&elements, "vis", WaitState::Visible));
    assert!(!wait_satisfied(&elements, "vis", WaitState::Absent));

    assert!(wait_satisfied(&elements, "hid", WaitState::Present));
    assert!(!wait_satisfied(&elements, "hid", WaitState::Visible));
    assert!(!wait_satisfied(&elements, "hid", WaitState::Absent));

    assert!(!wait_satisfied(&elements, "gone", WaitState::Present));
    assert!(!wait_satisfied(&elements, "gone", WaitState::Visible));
    assert!(wait_satisfied(&elements, "gone", WaitState::Absent));

    let ping_resp = ControlResponse::ok(serde_json::json!({
        "version": "0.1.0",
        "window": { "width": 1280.0, "height": 820.0 },
        "elements": 3
    }));
    assert_eq!(
        format_human(&ControlCommand::Ping, &ping_resp),
        "Potion 0.1.0 · 1280x820 · 3 elements\n"
    );
}

struct ControlHarness {
    clicks: usize,
    dup_clicked: Vec<usize>,
    ever_hovered: bool,
    scrolled_dy: Option<f32>,
    escaped: bool,
    input: Entity<InputState>,
}

impl ControlHarness {
    fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let input = cx.new(|cx| InputState::new(window, cx).placeholder("Type here"));
        Self {
            clicks: 0,
            dup_clicked: Vec::new(),
            ever_hovered: false,
            scrolled_dy: None,
            escaped: false,
            input,
        }
    }
}

impl Render for ControlHarness {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let mut root = div()
            .id("harness_root")
            .size_full()
            .flex()
            .flex_col()
            .gap(px(8.0))
            .p(px(12.0))
            .on_key_down(cx.listener(|this, event: &gpui_kit::KeyDownEvent, _, cx| {
                if event.keystroke.key == "escape" {
                    this.escaped = true;
                    cx.notify();
                }
            }))
            .child(
                Button::new("action_btn")
                    .label("Run action")
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.clicks += 1;
                        cx.notify();
                    })),
            )
            .child(Button::new("disabled_btn").label("Locked").disabled(true))
            .child(
                div()
                    .id("group_a")
                    .child(Button::new("dup_item").label("First").on_click(cx.listener(|this, _, _, cx| {
                        this.dup_clicked.push(0);
                        cx.notify();
                    }))),
            )
            .child(
                div()
                    .id("group_b")
                    .child(Button::new("dup_item").label("Second").on_click(cx.listener(|this, _, _, cx| {
                        this.dup_clicked.push(1);
                        cx.notify();
                    }))),
            )
            .child(
                div()
                    .id("hover_box")
                    .w(px(120.0))
                    .h(px(32.0))
                    .on_hover(cx.listener(|this, hovered, _, cx| {
                        if *hovered {
                            this.ever_hovered = true;
                        }
                        cx.notify();
                    }))
                    .test_support(),
            )
            .child(
                div()
                    .id("scroll_box")
                    .w(px(120.0))
                    .h(px(60.0))
                    .on_scroll(cx.listener(|this, event: &gpui_kit::ScrollEvent, _, cx| {
                        if let ScrollDelta::Pixels(p) = event.delta {
                            this.scrolled_dy = Some(f32::from(p.y));
                            cx.notify();
                        }
                    }))
                    .test_support(),
            )
            .child(Input::new(&self.input).id("note_input"));

        if self.clicks > 0 {
            root = root.child(
                div()
                    .id("clicked_badge")
                    .w(px(100.0))
                    .h(px(24.0))
                    .aria_label("Clicked")
                    .test_support(),
            );
        }
        root
    }
}

fn open_harness(cx: &mut TestAppContext) -> (gpui_kit::AnyWindowHandle, Entity<ControlHarness>) {
    cx.update(gpui_kit::init);
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(800.0), px(600.0)),
        ))),
        ..Default::default()
    };
    cx.update(|cx| {
        gpui_kit::open_window(opts, cx, |window, cx| cx.new(|cx| ControlHarness::new(window, cx)))
            .expect("open control harness window")
    })
}

#[gpui_kit::test]
fn handler_runs_tree_click_hover_scroll_type_key_text_and_errors(cx: &mut TestAppContext) {
    let (window, view) = open_harness(cx);

    cx.update_window(window, |_, win, cx| {
        let ping = handle_command(ControlCommand::Ping, win, cx);
        assert!(ping.ok);
        assert_eq!(ping.data["version"], env!("CARGO_PKG_VERSION"));
        assert_eq!(ping.data["window"]["width"], 800.0);
        assert!(ping.data["elements"].as_u64().unwrap() >= 6);

        let tree = handle_command(ControlCommand::Tree { visible_only: true }, win, cx);
        assert!(tree.ok);
        let elems: Vec<ElementNode> = serde_json::from_value(tree.data["elements"].clone()).unwrap();
        let action = elems.iter().find(|e| e.id == "action_btn").expect("action_btn in tree");
        assert!(action.visible);
        assert_eq!(action.label.as_deref(), Some("Run action"));
        assert!(action.bounds.w > 0.0 && action.bounds.h > 0.0);

        // Click arrives at button handler.
        let clicked = handle_command(
            ControlCommand::Click { id: "action_btn".into(), index: None },
            win,
            cx,
        );
        assert!(clicked.ok, "click failed: {clicked:?}");

        // Disabled button returns clear error.
        let dis = handle_command(
            ControlCommand::Click { id: "disabled_btn".into(), index: None },
            win,
            cx,
        );
        assert!(!dis.ok);
        assert!(dis.error.unwrap().contains("disabled"));

        // Typo returns closest visible ids.
        let missing = handle_command(
            ControlCommand::Click { id: "action_bt".into(), index: None },
            win,
            cx,
        );
        assert!(!missing.ok);
        assert!(missing.error.unwrap().contains("action_btn"));

        // Ambiguous id requires index; passing index=1 hits the second button.
        let ambig = handle_command(
            ControlCommand::Click { id: "dup_item".into(), index: None },
            win,
            cx,
        );
        assert!(!ambig.ok);
        assert!(ambig.error.unwrap().contains("ambiguous"));

        let second = handle_command(
            ControlCommand::Click { id: "dup_item".into(), index: Some(1) },
            win,
            cx,
        );
        assert!(second.ok, "indexed click failed: {second:?}");

        // Hover and scroll reach the target elements.
        let hov = handle_command(
            ControlCommand::Hover { id: "hover_box".into(), index: None },
            win,
            cx,
        );
        assert!(hov.ok, "hover failed: {hov:?}");

        let scr = handle_command(
            ControlCommand::Scroll { id: "scroll_box".into(), dy: -120.0, index: None },
            win,
            cx,
        );
        assert!(scr.ok, "scroll failed: {scr:?}");

        // Type into focused input after clicking it, then read back via `text`.
        let focus_input = handle_command(
            ControlCommand::Click { id: "note_input".into(), index: None },
            win,
            cx,
        );
        assert!(focus_input.ok, "input click failed: {focus_input:?}");

        let typed = handle_command(ControlCommand::Type { text: "hola".into() }, win, cx);
        assert!(typed.ok, "type failed: {typed:?}");

        let txt = handle_command(
            ControlCommand::Text { id: "note_input".into(), index: None },
            win,
            cx,
        );
        assert!(txt.ok, "text failed: {txt:?}");
        assert_eq!(txt.data["value"].as_str(), Some("hola"));

        // Keystroke dispatches cleanly and rejects invalid syntax without panicking.
        let bad_key = handle_command(ControlCommand::Key { keys: "ctrl-alt-foo-bar".into() }, win, cx);
        assert!(!bad_key.ok);
        let esc = handle_command(ControlCommand::Key { keys: "escape".into() }, win, cx);
        assert!(esc.ok, "key failed: {esc:?}");
    })
    .unwrap();

    view.read_with(cx, |v, cx| {
        assert_eq!(v.clicks, 1);
        assert_eq!(v.dup_clicked, vec![1]);
        assert!(v.ever_hovered);
        assert_eq!(v.scrolled_dy, Some(-120.0));
        assert!(v.escaped);
        assert_eq!(v.input.read(cx).value().as_str(), "hola");
    });
}

#[cfg(unix)]
#[gpui_kit::test]
fn unix_socket_roundtrip_tree_click_and_wait(cx: &mut TestAppContext) {
    let dir = tempdir().unwrap();
    let sock_path = dir.path().join("potion-control.sock");
    // Pre-create a stale file to verify the server replaces it cleanly.
    std::fs::write(&sock_path, b"stale").unwrap();

    let (server, rx) = ControlServer::start(sock_path.clone()).expect("start control server");
    let mode = std::fs::metadata(&sock_path).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode, 0o600, "control socket must have 0600 permissions");

    let (window, view) = open_harness(cx);

    let client_sock = sock_path.clone();
    let client_thread = std::thread::spawn(move || -> Vec<ControlResponse> {
        let mut stream = UnixStream::connect(&client_sock).expect("connect to control socket");
        stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let mut reader = BufReader::new(stream.try_clone().unwrap());

        let requests = [
            r#"{"cmd":"tree","visible_only":true}"#,
            r#"{"cmd":"click","id":"action_btn"}"#,
            r#"{"cmd":"wait","id":"clicked_badge","state":"visible","timeout_ms":2000}"#,
        ];
        let mut out = Vec::new();
        for req in requests {
            writeln!(stream, "{req}").unwrap();
            stream.flush().unwrap();
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            out.push(serde_json::from_str::<ControlResponse>(&line).expect("valid response json"));
        }
        out
    });

    // Drain incoming socket requests on the test thread so OS socket threads never wake
    // GPUI's single-threaded TestScheduler directly.
    let deadline = Instant::now() + Duration::from_secs(5);
    while !client_thread.is_finished() {
        assert!(Instant::now() < deadline, "timed out waiting for socket roundtrip");
        while let Ok(req) = rx.try_recv() {
            cx.spawn(async move |mut cx| {
                let response = handle_line_async(&req.line, window, &mut cx).await;
                let _ = req.reply.try_send(response);
            })
            .detach();
            cx.run_until_parked();
        }
        std::thread::sleep(Duration::from_millis(2));
    }
    cx.run_until_parked();

    let responses = client_thread.join().expect("client thread panicked");
    assert_eq!(responses.len(), 3);
    assert!(responses[0].ok, "tree failed: {:?}", responses[0]);
    let elems: Vec<ElementNode> = serde_json::from_value(responses[0].data["elements"].clone()).unwrap();
    assert!(elems.iter().any(|e| e.id == "action_btn"));
    assert!(!elems.iter().any(|e| e.id == "clicked_badge"));

    assert!(responses[1].ok, "click failed: {:?}", responses[1]);
    assert!(responses[2].ok, "wait failed: {:?}", responses[2]);

    view.read_with(cx, |v, _| assert_eq!(v.clicks, 1));
    drop(server);
    assert!(!sock_path.exists(), "socket file should be removed on drop");
}

#[gpui_kit::test]
async fn wait_polls_until_element_appears_and_times_out_with_error(cx: &mut TestAppContext) {
    let (window, view) = open_harness(cx);

    // Timeout case: element never appears, error suggests closest visible ids.
    let mut async_cx = cx.to_async();
    let timeout_resp = handle_line_async(
        r#"{"cmd":"wait","id":"clicked_badg","state":"visible","timeout_ms":40}"#,
        window,
        &mut async_cx,
    )
    .await;
    assert!(!timeout_resp.ok);
    let err = timeout_resp.error.unwrap();
    assert!(err.contains("Timed out after 40 ms"), "got: {err}");
    assert!(err.contains("action_btn"), "got: {err}");

    // Polling success case: element appears after 30 ms while wait polls every 16 ms.
    let delayed_view = view.clone();
    let timer_exec = cx.background_executor.clone();
    cx.spawn(async move |mut cx| {
        timer_exec.timer(Duration::from_millis(30)).await;
        let _ = delayed_view.update(&mut cx, |v, cx| {
            v.clicks = 1;
            cx.notify();
        });
    })
    .detach();

    let ok_resp = handle_line_async(
        r#"{"cmd":"wait","id":"clicked_badge","state":"visible","timeout_ms":500}"#,
        window,
        &mut async_cx,
    )
    .await;
    assert!(ok_resp.ok, "wait should succeed after delayed reveal: {ok_resp:?}");
    assert!(ok_resp.data["elapsed_ms"].as_u64().unwrap() >= 16);
}

#[test]
fn targets_by_id_exact_label_or_partial_text_on_visible_elements() {
    use super::protocol::resolve_element;
    let mut search = node("input-4294967354", &["root", "input-4294967354"], true, None);
    search.label = Some("Buscar".into());
    let mut hidden = node("input-9", &["root", "input-9"], false, None);
    hidden.label = Some("Buscar".into());
    let plus = node("sidebar_plus", &["root", "sidebar_plus"], true, None);
    let all = vec![search, hidden, plus];
    assert_eq!(resolve_element(&all, "sidebar_plus", None).unwrap().id, "sidebar_plus");
    // Only the visible "Buscar" counts, so it isn't ambiguous.
    assert_eq!(resolve_element(&all, "=Buscar", None).unwrap().id, "input-4294967354");
    assert_eq!(resolve_element(&all, "~Busc", None).unwrap().id, "input-4294967354");
    assert!(resolve_element(&all, "=Busc", None).is_err());
}

#[gpui_kit::test]
fn control_key_enter_sends_from_composer_and_shift_enter_inserts_newline(cx: &mut TestAppContext) {
    use crate::protocol::models::{PermissionMode, SendMode, SessionSettings};
    use crate::ui::chat::composer::{render_composer, ComposerHost, ComposerState};
    use crate::ui::chat::model_menu::{ModelMenuHost, ModelPickerState};

    struct ComposerControlHarness {
        composer: ComposerState,
        settings: SessionSettings,
        sent: Vec<String>,
    }

    impl ModelMenuHost for ComposerControlHarness {
        fn model_picker(&self) -> &ModelPickerState { &self.composer.model_picker }
        fn model_picker_mut(&mut self) -> &mut ModelPickerState { &mut self.composer.model_picker }
        fn on_settings_change(&mut self, _: SessionSettings, _: &mut Context<Self>) {}
    }

    impl ComposerHost for ComposerControlHarness {
        fn composer(&self) -> &ComposerState { &self.composer }
        fn composer_mut(&mut self) -> &mut ComposerState { &mut self.composer }
        fn on_composer_text_change(&mut self, _: &str, _: &mut Context<Self>) {}
        fn on_send_message(&mut self, _: SendMode, window: &mut Window, cx: &mut Context<Self>) {
            let text = self.composer.text(cx);
            if text.trim().is_empty() {
                return;
            }
            self.composer.clear(window, cx);
            self.sent.push(text);
            cx.notify();
        }
        fn on_interrupt_session(&mut self, _: &mut Context<Self>) {}
    }

    impl Render for ComposerControlHarness {
        fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
            div().size_full().flex().flex_col().justify_end().child(render_composer(
                self,
                &self.settings,
                &[],
                "claude",
                0,
                None,
                None,
                None,
                720.0,
                true,
                cx,
            ))
        }
    }

    cx.update(gpui_kit::init);
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(800.0), px(400.0)),
        ))),
        ..Default::default()
    };
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(opts, cx, |window, cx| {
            cx.new(|cx| ComposerControlHarness {
                composer: ComposerState::new(window, cx),
                settings: SessionSettings {
                    model: "sonnet".into(),
                    effort: None,
                    permission_mode: PermissionMode::Default,
                },
                sent: Vec::new(),
            })
        })
        .unwrap()
    });

    // Simulate a hidden/unfocused window (like verify-potion-desktop) before clicking/typing/pressing Enter.
    gpui_kit::VisualTestContext::from_window(window, cx).deactivate_window();

    // Click composer, type first line, shift-enter for newline, type second line, then enter to send.
    cx.update_window(window, |_, win, cx| {
        let tree = handle_command(ControlCommand::Tree { visible_only: true }, win, cx);
        let elems: Vec<ElementNode> = serde_json::from_value(tree.data["elements"].clone()).unwrap();
        let input_id = elems
            .iter()
            .find(|e| e.role.as_deref() == Some("TextInput") || e.id.starts_with("input-"))
            .map(|e| e.id.clone())
            .expect("composer textarea should appear in tree");
        assert!(handle_command(ControlCommand::Click { id: input_id, index: None }, win, cx).ok);
        assert!(handle_command(ControlCommand::Type { text: "hola".into() }, win, cx).ok);
        assert!(handle_command(ControlCommand::Key { keys: "shift-enter".into() }, win, cx).ok);
        assert!(handle_command(ControlCommand::Type { text: "mundo".into() }, win, cx).ok);
    })
    .unwrap();
    view.read_with(cx, |v, cx| {
        assert!(v.sent.is_empty(), "shift-enter must not send, got {:?}", v.sent);
        assert_eq!(v.composer.text(cx), "hola\nmundo");
    });

    cx.update_window(window, |_, win, cx| {
        assert!(handle_command(ControlCommand::Key { keys: "enter".into() }, win, cx).ok);
    })
    .unwrap();
    view.read_with(cx, |v, cx| {
        assert_eq!(v.sent, vec!["hola\nmundo".to_string()], "enter must send without trailing newline");
        assert_eq!(v.composer.text(cx), "", "composer must clear after sending");
    });
}
