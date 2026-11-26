//! A live page painted from hub frames, with mouse, wheel and keys sent back to it. The Browser panel
//! and the artifact viewer each have one (`Screen`).
use super::browser_input::{cdp_button, cdp_modifiers, key_payload, page_point};
use crate::protocol::browser::BrowserMousePayload;
use crate::state::browser_state::PaneFrame;
use gpui_kit::{
    canvas, div, img, px, Bounds, Context, FocusHandle, InteractiveElement, IntoElement, KeyDownEvent, MouseButton,
    MouseDownEvent, MouseMoveEvent, MouseUpEvent, ObjectFit, ParentElement, Pixels, ScrollEvent, Styled, StyledImage,
};
use std::cell::Cell;
use std::rc::Rc;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Screen {
    /// The project's shared browser (right panel).
    Panel,
    /// The artifact viewer (its own Chromium).
    Viewer,
}

impl Screen {
    pub fn id(self) -> &'static str {
        match self {
            Screen::Panel => "browser_screen",
            Screen::Viewer => "artifact_screen",
        }
    }
}

pub trait ScreenHost: Sized + 'static {
    fn screen_focus(&self, screen: Screen) -> &FocusHandle;
    /// Where the screen was painted last frame (to map clicks and size the page).
    fn screen_bounds(&self, screen: Screen) -> Rc<Cell<Option<Bounds<Pixels>>>>;
    /// Mouse input in page pixels; the host fills in the project.
    fn on_screen_mouse(&mut self, screen: Screen, input: BrowserMousePayload, cx: &mut Context<Self>);
    fn on_screen_key(&mut self, screen: Screen, key: String, text: Option<String>, modifiers: u8, cx: &mut Context<Self>);
}

pub fn render_screen<V: ScreenHost>(host: &V, screen: Screen, frame: Option<&PaneFrame>, cx: &mut Context<V>) -> impl IntoElement {
    let bounds = host.screen_bounds(screen);
    let (pw, ph) = frame.map(|f| (f.width, f.height)).unwrap_or((1.0, 1.0));
    let at = move |b: &Rc<Cell<Option<Bounds<Pixels>>>>, pos| b.get().map(|bb| page_point(pos, bb, pw, ph));
    let mouse = |kind: &'static str, (x, y): (f64, f64), button: &'static str, clicks: usize, m: &gpui_kit::Modifiers| BrowserMousePayload {
        project_dir: String::new(),
        kind,
        x,
        y,
        button,
        click_count: clicks.min(3) as u8,
        delta_x: 0.0,
        delta_y: 0.0,
        modifiers: cdp_modifiers(m),
    };
    let (b_down, b_up, b_move, b_wheel, b_paint) = (bounds.clone(), bounds.clone(), bounds.clone(), bounds.clone(), bounds);

    div()
        .id(screen.id())
        .track_focus(host.screen_focus(screen))
        .relative()
        .size_full()
        .on_mouse_down(MouseButton::Left, cx.listener(move |v, e: &MouseDownEvent, window, cx| {
            v.screen_focus(screen).focus(window, cx);
            if let Some(p) = at(&b_down, e.position) {
                v.on_screen_mouse(screen, mouse("mousePressed", p, cdp_button(e.button), e.click_count, &e.modifiers), cx);
            }
        }))
        .on_mouse_up(MouseButton::Left, cx.listener(move |v, e: &MouseUpEvent, _, cx| {
            if let Some(p) = at(&b_up, e.position) {
                v.on_screen_mouse(screen, mouse("mouseReleased", p, cdp_button(e.button), e.click_count, &e.modifiers), cx);
            }
        }))
        .on_mouse_move(cx.listener(move |v, e: &MouseMoveEvent, _, cx| {
            if let Some(p) = at(&b_move, e.position) {
                let button = e.pressed_button.map(cdp_button).unwrap_or("none");
                v.on_screen_mouse(screen, mouse("mouseMoved", p, button, 0, &e.modifiers), cx);
            }
        }))
        .on_scroll(cx.listener(move |v, e: &ScrollEvent, _, cx| {
            if let Some(p) = at(&b_wheel, e.position) {
                let d = e.delta.pixel_delta(px(16.0));
                let mut m = mouse("mouseWheel", p, "none", 0, &e.modifiers);
                (m.delta_x, m.delta_y) = (-f64::from(f32::from(d.x)), -f64::from(f32::from(d.y)));
                v.on_screen_mouse(screen, m, cx);
            }
        }))
        .on_key_down(cx.listener(move |v, e: &KeyDownEvent, _, cx| {
            if let Some((key, text)) = key_payload(&e.keystroke) {
                v.on_screen_key(screen, key, text, cdp_modifiers(&e.keystroke.modifiers), cx);
                cx.stop_propagation();
            }
        }))
        .child(canvas(move |b, _, _| b_paint.set(Some(b)), |_, _, _, _| {}).absolute().size_full())
        .children(frame.map(|f| img(f.image.clone()).absolute().size_full().object_fit(ObjectFit::Fill)))
}
