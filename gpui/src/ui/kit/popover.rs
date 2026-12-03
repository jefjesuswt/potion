//! Dismissible floating popover state and menu card wrapper (outside click + Escape).
use crate::theme::PotionColors;
use crate::ui::menu::menu_card;
use gpui_kit::{
    Context, Div, FocusHandle, InteractiveElement, KeyDownEvent, MouseDownEvent, Pixels, Point,
    Window,
};
use std::rc::Rc;

/// Open/closed state for a floating menu popover that dismisses on outside click and Escape.
pub struct PopoverState {
    pub open: bool,
    /// Where the last outside mouse-down closed this popover, so the same click on its trigger stays closed.
    closed_at: Option<Point<Pixels>>,
    pub focus: FocusHandle,
}

impl PopoverState {
    pub fn new<V: 'static>(cx: &mut Context<V>) -> Self {
        Self { open: false, closed_at: None, focus: cx.focus_handle() }
    }

    /// Toggles on trigger mouse-down, ignoring the mouse-down that just dismissed the popover outside.
    pub fn toggle_at<V: 'static>(&mut self, at: Point<Pixels>, window: &mut Window, cx: &mut Context<V>) {
        if self.closed_at.take() != Some(at) {
            self.open = !self.open;
            if self.open {
                self.focus.focus(window, cx);
            }
        }
        cx.notify();
    }

    /// Closes the popover immediately (option chosen or Escape pressed).
    pub fn close<V: 'static>(&mut self, cx: &mut Context<V>) {
        if self.open {
            self.open = false;
            self.closed_at = None;
            cx.notify();
        }
    }

    /// Closes from an outside mouse-down, remembering `at` so clicking the trigger doesn't immediately reopen.
    pub fn close_outside<V: 'static>(&mut self, at: Point<Pixels>, cx: &mut Context<V>) {
        if self.open {
            self.open = false;
            self.closed_at = Some(at);
            cx.notify();
        }
    }

    /// Convenience dispatcher for `popover_card`'s dismiss callback.
    pub fn dismiss<V: 'static>(&mut self, at: Option<Point<Pixels>>, cx: &mut Context<V>) {
        match at {
            Some(pos) => self.close_outside(pos, cx),
            None => self.close(cx),
        }
    }
}

/// Attaches focus tracking, outside-click dismissal and Escape dismissal to any container.
pub fn dismissible<V: 'static>(
    el: Div,
    focus: &FocusHandle,
    on_dismiss: impl Fn(&mut V, Option<Point<Pixels>>, &mut Context<V>) + 'static,
    cx: &mut Context<V>,
) -> Div {
    let on_dismiss = Rc::new(on_dismiss);
    let on_out = Rc::clone(&on_dismiss);
    el.track_focus(focus)
        .on_mouse_down_out(cx.listener(move |v, e: &MouseDownEvent, _, cx| {
            on_out(v, Some(e.position), cx);
        }))
        .on_key_down(cx.listener(move |v, e: &KeyDownEvent, _, cx| {
            if e.keystroke.key == "escape" {
                on_dismiss(v, None, cx);
                cx.stop_propagation();
            }
        }))
}

/// Floating menu card wired with focus tracking, outside-click dismissal and Escape dismissal.
pub fn popover_card<V: 'static>(
    focus: &FocusHandle,
    c: PotionColors,
    on_dismiss: impl Fn(&mut V, Option<Point<Pixels>>, &mut Context<V>) + 'static,
    cx: &mut Context<V>,
) -> Div {
    // occlude: un clic en el menú no llega a lo que hay debajo (antes «New debate» abría la fila de debajo).
    dismissible(menu_card(c), focus, on_dismiss, cx).occlude()
}
