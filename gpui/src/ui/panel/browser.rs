//! "Browser" tab of the right panel: the project's shared browser, live (docs/features/browser.md).
use super::screen::{render_screen, Screen, ScreenHost};
use crate::i18n::tr;
use crate::protocol::browser::HistoryAction;
use crate::state::browser_state::BrowserPaneState;
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, Context, Entity, InteractiveElement, IntoElement, ParentElement, Styled};

pub trait BrowserHost: ScreenHost {
    fn browser_url_input(&self) -> &Entity<InputState>;
    fn on_browser_start(&mut self, cx: &mut Context<Self>);
    fn on_browser_history(&mut self, action: HistoryAction, cx: &mut Context<Self>);
    fn on_browser_select_tab(&mut self, target_id: String, cx: &mut Context<Self>);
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
        render_screen(host, Screen::Panel, pane.frame.as_ref(), cx).into_any_element()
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

