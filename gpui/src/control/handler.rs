//! Executes control commands against the main GPUI window on the app thread.
use super::protocol::{
    check_clickable, check_visible, closest_visible_ids, parse_command, resolve_element,
    wait_satisfied, ControlCommand, ControlResponse, ElementNode, WaitState,
};
use super::server::{ControlServer, IncomingRequest};
use super::snapshot::collect_elements;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    point, px, AnyWindowHandle, App, AppContext, AsyncApp, InputEvent, Keystroke, MouseButton,
    MouseDownEvent, MouseMoveEvent, MouseUpEvent, ScrollDelta, ScrollEvent, Window,
};
use serde_json::json;
use std::time::Duration;

const WAIT_POLL_INTERVAL: Duration = Duration::from_millis(16);

/// Spawns the app-thread loop that drains incoming socket requests against `window`.
/// When `server` is supplied, its socket lives until the app loop exits.
pub fn attach_control_loop(
    rx: async_channel::Receiver<IncomingRequest>,
    window: AnyWindowHandle,
    server: Option<ControlServer>,
    cx: &mut App,
) {
    cx.spawn(async move |cx: &mut AsyncApp| {
        let _server = server;
        while let Ok(req) = rx.recv().await {
            let response = handle_line_async(&req.line, window, cx).await;
            let _ = req.reply.send(response).await;
        }
    })
    .detach();
}

/// Parses and executes one JSON request line asynchronously against `window`.
pub async fn handle_line_async(
    line: &str,
    window: AnyWindowHandle,
    cx: &mut AsyncApp,
) -> ControlResponse {
    match parse_command(line) {
        Ok(cmd) => execute_command_async(cmd, window, cx).await,
        Err(err) => ControlResponse::err(err),
    }
}

/// Executes a parsed command asynchronously, polling frame-by-frame for `wait`.
pub async fn execute_command_async(
    cmd: ControlCommand,
    window: AnyWindowHandle,
    cx: &mut AsyncApp,
) -> ControlResponse {
    if let ControlCommand::Wait { id, state, timeout_ms } = cmd {
        return handle_wait(&id, state, timeout_ms, window, cx).await;
    }
    let resp = match cx.update_window(window, |_, win, cx| handle_command(cmd, win, cx)) {
        Ok(resp) => resp,
        Err(err) => {
            return ControlResponse::err(format!(
                "Main window is no longer available: {err}. Restart Potion with --control."
            ));
        }
    };
    // Flush effects emitted during dispatch (e.g. InputEvent::PressEnter -> send/clear) into a painted frame.
    let _ = cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        win.refresh();
    });
    resp
}

/// Executes a synchronous control command directly against `window`.
pub fn handle_command(cmd: ControlCommand, window: &mut Window, cx: &mut App) -> ControlResponse {
    match cmd {
        ControlCommand::Ping => handle_ping(window, cx),
        ControlCommand::Tree { visible_only } => handle_tree(visible_only, window, cx),
        ControlCommand::Click { id, index } => handle_click(&id, index, window, cx),
        ControlCommand::Hover { id, index } => handle_hover(&id, index, window, cx),
        ControlCommand::Type { text } => handle_type(&text, window, cx),
        ControlCommand::Key { keys } => handle_key(&keys, window, cx),
        ControlCommand::Scroll { id, dy, index } => handle_scroll(&id, dy, index, window, cx),
        ControlCommand::Text { id, index } => handle_text(&id, index, window, cx),
        ControlCommand::Wait { id, state, .. } => {
            window.render_frame(cx);
            let elements = collect_elements(window);
            if wait_satisfied(&elements, &id, state) {
                ControlResponse::ok(json!({ "id": id, "state": state, "elapsed_ms": 0 }))
            } else {
                ControlResponse::err(wait_timeout_error(&elements, &id, state, 0))
            }
        }
    }
}

fn resolve_target_center(
    window: &mut Window,
    cx: &mut App,
    id: &str,
    index: Option<usize>,
    require_enabled: bool,
) -> Result<(String, f32, f32), ControlResponse> {
    window.render_frame(cx);
    let elements = collect_elements(window);
    let elem = resolve_element(&elements, id, index).map_err(ControlResponse::err)?;
    let check = if require_enabled { check_clickable(elem) } else { check_visible(elem) };
    let (x, y) = check.map_err(ControlResponse::err)?;
    Ok((elem.id.clone(), x, y))
}

fn handle_ping(window: &mut Window, cx: &mut App) -> ControlResponse {
    window.render_frame(cx);
    let size = window.viewport_size();
    let count = collect_elements(window).len();
    ControlResponse::ok(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "window": { "width": f32::from(size.width), "height": f32::from(size.height) },
        "elements": count,
    }))
}

fn handle_tree(visible_only: bool, window: &mut Window, cx: &mut App) -> ControlResponse {
    window.render_frame(cx);
    let mut elements = collect_elements(window);
    if visible_only {
        elements.retain(|e| e.visible);
    }
    ControlResponse::ok(json!({ "elements": elements }))
}

fn handle_click(id: &str, index: Option<usize>, window: &mut Window, cx: &mut App) -> ControlResponse {
    let (resolved_id, x, y) = match resolve_target_center(window, cx, id, index, true) {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let (pos, modifiers) = (point(px(x), px(y)), window.modifiers());
    dispatch_and_render(window, MouseMoveEvent { position: pos, pressed_button: None, modifiers }, cx);
    dispatch_and_render(window, MouseDownEvent { button: MouseButton::Left, position: pos, modifiers, click_count: 1, first_mouse: false }, cx);
    dispatch_and_render(window, MouseUpEvent { button: MouseButton::Left, position: pos, modifiers, click_count: 1 }, cx);
    window.refresh();
    ControlResponse::ok(json!({ "id": resolved_id, "x": x, "y": y }))
}

fn handle_hover(id: &str, index: Option<usize>, window: &mut Window, cx: &mut App) -> ControlResponse {
    let (resolved_id, x, y) = match resolve_target_center(window, cx, id, index, false) {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let (pos, modifiers) = (point(px(x), px(y)), window.modifiers());
    dispatch_and_render(window, MouseMoveEvent { position: pos, pressed_button: None, modifiers }, cx);
    window.refresh();
    ControlResponse::ok(json!({ "id": resolved_id, "x": x, "y": y }))
}

fn handle_type(text: &str, window: &mut Window, cx: &mut App) -> ControlResponse {
    window.render_frame(cx);
    if window.focused(cx).is_none() {
        return ControlResponse::err("No element has keyboard focus. Click an input element first before calling 'type'.");
    }
    window.input(text, cx);
    window.refresh();
    ControlResponse::ok(json!({ "typed": text.chars().count() }))
}

fn handle_key(keys: &str, window: &mut Window, cx: &mut App) -> ControlResponse {
    let tokens: Vec<String> = keys.split_whitespace().map(normalize_key_token).collect();
    if tokens.is_empty() {
        return ControlResponse::err("Empty keys. Pass a keystroke in GPUI format such as 'escape', 'enter', or 'ctrl-a'.");
    }
    let os = cx.platform_info().os;
    for tok in &tokens {
        if let Err(err) = Keystroke::parse_with_os(tok, os) {
            return ControlResponse::err(format!("Invalid keystroke \"{tok}\": {err}. Use GPUI syntax like 'escape', 'enter', 'ctrl-a', or 'shift-tab'."));
        }
    }
    for tok in &tokens {
        window.press(tok, cx);
    }
    window.refresh();
    ControlResponse::ok(json!({ "keys": keys }))
}

fn normalize_key_token(tok: &str) -> String {
    match tok.rsplit_once('-') {
        Some((mods, key)) if key.eq_ignore_ascii_case("return") => format!("{mods}-enter"),
        None if tok.eq_ignore_ascii_case("return") => "enter".to_string(),
        _ => tok.to_string(),
    }
}

fn handle_scroll(id: &str, dy: f32, index: Option<usize>, window: &mut Window, cx: &mut App) -> ControlResponse {
    let (resolved_id, x, y) = match resolve_target_center(window, cx, id, index, false) {
        Ok(v) => v,
        Err(resp) => return resp,
    };
    let (pos, modifiers) = (point(px(x), px(y)), window.modifiers());
    dispatch_and_render(window, MouseMoveEvent { position: pos, pressed_button: None, modifiers }, cx);
    dispatch_and_render(window, ScrollEvent { position: pos, delta: ScrollDelta::Pixels(point(px(0.0), px(dy))), modifiers, ..Default::default() }, cx);
    window.refresh();
    ControlResponse::ok(json!({ "id": resolved_id, "dy": dy }))
}

fn handle_text(id: &str, index: Option<usize>, window: &mut Window, cx: &mut App) -> ControlResponse {
    window.render_frame(cx);
    let elements = collect_elements(window);
    let elem = match resolve_element(&elements, id, index) {
        Ok(e) => e,
        Err(msg) => return ControlResponse::err(msg),
    };
    ControlResponse::ok(json!({
        "id": elem.id,
        "label": elem.label,
        "value": elem.value,
        "visible": elem.visible,
    }))
}

async fn handle_wait(
    id: &str,
    state: WaitState,
    timeout_ms: u64,
    window: AnyWindowHandle,
    cx: &mut AsyncApp,
) -> ControlResponse {
    let timeout = Duration::from_millis(timeout_ms);
    let mut elapsed = Duration::ZERO;
    loop {
        let check = cx.update_window(window, |_, win, cx| {
            win.render_frame(cx);
            let elements = collect_elements(win);
            let done = wait_satisfied(&elements, id, state);
            (done, if !done && elapsed >= timeout { elements } else { Vec::new() })
        });
        let (done, last_elements) = match check {
            Ok(v) => v,
            Err(err) => {
                return ControlResponse::err(format!("Window closed while waiting for \"{id}\": {err}."));
            }
        };
        if done {
            return ControlResponse::ok(json!({
                "id": id,
                "state": state,
                "elapsed_ms": elapsed.as_millis() as u64,
            }));
        }
        if elapsed >= timeout {
            return ControlResponse::err(wait_timeout_error(&last_elements, id, state, timeout_ms));
        }
        let step = WAIT_POLL_INTERVAL.min(timeout - elapsed);
        cx.background_executor().timer(step).await;
        elapsed += step;
    }
}

fn dispatch_and_render(window: &mut Window, event: impl InputEvent, cx: &mut App) {
    window.dispatch_event(event.to_platform_input(), cx);
    window.render_frame(cx);
}

fn wait_timeout_error(elements: &[ElementNode], id: &str, state: WaitState, timeout_ms: u64) -> String {
    let present = elements.iter().any(|e| e.id == id);
    let detail = match state {
        WaitState::Visible if present => " (element is present in the tree but not visible)".into(),
        WaitState::Absent => " (element is still present)".into(),
        _ => {
            let suggestions = closest_visible_ids(elements, id, 5);
            if suggestions.is_empty() { String::new() } else { format!(" Closest visible ids: {}.", suggestions.join(", ")) }
        }
    };
    format!(
        "Timed out after {timeout_ms} ms waiting for \"{id}\" to be {}.{} Run 'potion-ctl tree' to inspect current elements.",
        state.as_str(),
        detail
    )
}
