//! "Browser" tab of the right panel: the project's shared browser, live (docs/features/browser.md).
use super::browser_input::{cdp_button, cdp_modifiers, key_payload, page_point};
use crate::i18n::tr;
use crate::protocol::browser::{BrowserMousePayload, HistoryAction};
use crate::state::browser_state::BrowserPaneState;
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::label::Label;
use gpui_kit::{
    canvas, div, img, px, Bounds, Context, Entity, FocusHandle, FontWeight, InteractiveElement, IntoElement, KeyDownEvent,
    MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, ObjectFit, ParentElement, Pixels, ScrollEvent,
    Styled, StyledImage,
};
use std::cell::Cell;
use std::rc::Rc;

pub trait BrowserHost: Sized + 'static {
    fn browser_focus(&self) -> &FocusHandle;
    fn browser_url_input(&self) -> &Entity<InputState>;
    /// Where the screen was painted last frame (to map clicks and size the page).
    fn browser_bounds(&self) -> Rc<Cell<Option<Bounds<Pixels>>>>;
    fn on_browser_start(&mut self, cx: &mut Context<Self>);
    fn on_browser_history(&mut self, action: HistoryAction, cx: &mut Context<Self>);
    fn on_browser_select_tab(&mut self, target_id: String, cx: &mut Context<Self>);
    fn on_browser_mouse(&mut self, input: BrowserMousePayload, cx: &mut Context<Self>);
    fn on_browser_key(&mut self, key: String, text: Option<String>, modifiers: u8, cx: &mut Context<Self>);
    fn on_toggle_artifacts(&mut self, cx: &mut Context<Self>);
    fn on_open_artifact(&mut self, name: String, cx: &mut Context<Self>);
}

pub fn render_browser_panel<V: BrowserHost>(host: &V, pane: &BrowserPaneState, dark: bool, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(dark);
    let running = pane.state.as_ref().is_some_and(|s| s.running);
    let history = |id: &'static str, label: &'static str, action: HistoryAction| {
        Button::new(id).ghost().label(label).on_click(cx.listener(move |v, _, _, cx| v.on_browser_history(action, cx)))
    };
    let toolbar = div()
        .flex()
        .items_center()
        .gap(px(4.0))
        .child(history("browser_back", "‹", HistoryAction::Back))
        .child(history("browser_forward", "›", HistoryAction::Forward))
        .child(history("browser_reload", "↻", HistoryAction::Reload))
        .child(div().id("browser_url").flex_1().min_w_0().child(Input::new(host.browser_url_input())));

    let tabs = pane.state.as_ref().filter(|s| s.tabs.len() > 1).map(|s| {
        div().flex().gap(px(4.0)).overflow_hidden().children(s.tabs.iter().map(|t| {
            let id = t.target_id.clone();
            let label = if t.title.is_empty() { t.url.clone() } else { t.title.clone() };
            let label: String = label.chars().take(28).collect();
            let b = Button::new(format!("browser_tab:{id}")).label(label);
            let b = if s.active_target_id.as_deref() == Some(id.as_str()) { b.primary() } else { b.ghost() };
            b.on_click(cx.listener(move |v, _, _, cx| v.on_browser_select_tab(id.clone(), cx)))
        }))
    });

    let body = if running {
        render_screen(host, pane, dark, cx).into_any_element()
    } else {
        render_idle(pane, dark, cx).into_any_element()
    };

    div()
        .flex_1()
        .min_h_0()
        .flex()
        .flex_col()
        .gap(px(6.0))
        .p(px(10.0))
        .child(toolbar)
        .children(tabs)
        .children(pane.artifacts_open.then(|| render_artifacts(pane, dark, cx)))
        .child(div().flex_1().min_h_0().rounded(px(10.0)).overflow_hidden().border_1().border_color(c.border).bg(c.surface2).child(body))
}

fn render_idle<V: BrowserHost>(pane: &BrowserPaneState, dark: bool, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(dark);
    let msg = if pane.loading {
        tr("Opening browser…").to_string()
    } else {
        pane.error.clone().unwrap_or_else(|| tr("No browser open for this project.").to_string())
    };
    div()
        .size_full()
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(10.0))
        .child(div().text_sm().text_color(c.muted).child(Label::new(msg)))
        .children((!pane.loading).then(|| {
            Button::new("browser_start").primary().label(tr("Open browser")).on_click(cx.listener(|v, _, _, cx| v.on_browser_start(cx)))
        }))
}

fn render_artifacts<V: BrowserHost>(pane: &BrowserPaneState, dark: bool, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(dark);
    let rows = pane.artifacts.iter().map(|a| {
        let name = a.name.clone();
        Button::new(format!("artifact:{}", a.name))
            .ghost()
            .label(format!("{} · v{}", a.title, a.latest))
            .on_click(cx.listener(move |v, _, _, cx| v.on_open_artifact(name.clone(), cx)))
    });
    div()
        .id("browser_artifacts_list")
        .p(px(6.0))
        .rounded(px(8.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .gap(px(2.0))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(Label::new(tr("Artifacts"))))
                .child(
                    Button::new("browser_artifacts_close")
                        .ghost()
                        .label("✕")
                        .on_click(cx.listener(|v, _, _, cx| v.on_toggle_artifacts(cx))),
                ),
        )
        .children(pane.artifacts.is_empty().then(|| div().text_xs().text_color(c.muted).child(Label::new(tr("No artifacts yet.")))))
        .children(rows)
}

fn render_screen<V: BrowserHost>(host: &V, pane: &BrowserPaneState, _dark: bool, cx: &mut Context<V>) -> impl IntoElement {
    let bounds = host.browser_bounds();
    let (pw, ph) = pane.frame.as_ref().map(|f| (f.width, f.height)).unwrap_or((1.0, 1.0));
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
        .id("browser_screen")
        .track_focus(host.browser_focus())
        .relative()
        .size_full()
        .on_mouse_down(MouseButton::Left, cx.listener(move |v, e: &MouseDownEvent, window, cx| {
            v.browser_focus().focus(window, cx);
            if let Some(p) = at(&b_down, e.position) {
                v.on_browser_mouse(mouse("mousePressed", p, cdp_button(e.button), e.click_count, &e.modifiers), cx);
            }
        }))
        .on_mouse_up(MouseButton::Left, cx.listener(move |v, e: &MouseUpEvent, _, cx| {
            if let Some(p) = at(&b_up, e.position) {
                v.on_browser_mouse(mouse("mouseReleased", p, cdp_button(e.button), e.click_count, &e.modifiers), cx);
            }
        }))
        .on_mouse_move(cx.listener(move |v, e: &MouseMoveEvent, _, cx| {
            if let Some(p) = at(&b_move, e.position) {
                let button = e.pressed_button.map(cdp_button).unwrap_or("none");
                v.on_browser_mouse(mouse("mouseMoved", p, button, 0, &e.modifiers), cx);
            }
        }))
        .on_scroll(cx.listener(move |v, e: &ScrollEvent, _, cx| {
            if let Some(p) = at(&b_wheel, e.position) {
                let d = e.delta.pixel_delta(px(16.0));
                let mut m = mouse("mouseWheel", p, "none", 0, &e.modifiers);
                (m.delta_x, m.delta_y) = (-f64::from(f32::from(d.x)), -f64::from(f32::from(d.y)));
                v.on_browser_mouse(m, cx);
            }
        }))
        .on_key_down(cx.listener(|v, e: &KeyDownEvent, _, cx| {
            if let Some((key, text)) = key_payload(&e.keystroke) {
                v.on_browser_key(key, text, cdp_modifiers(&e.keystroke.modifiers), cx);
                cx.stop_propagation();
            }
        }))
        .child(canvas(move |b, _, _| b_paint.set(Some(b)), |_, _, _, _| {}).absolute().size_full())
        .children(pane.frame.as_ref().map(|f| img(f.image.clone()).absolute().size_full().object_fit(ObjectFit::Fill)))
}
