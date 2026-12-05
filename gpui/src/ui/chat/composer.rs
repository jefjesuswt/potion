use crate::i18n::tr;
use crate::state::nodes_state::offline_composer_text;
use super::environment_chip::EnvironmentLabel;
use super::model_menu::{render_composer_footer, ModelMenuHost, ModelPickerState};
use crate::protocol::models::{SendMode, SessionSettings, SessionState};
use crate::protocol::persona::{ModelOption, SlashCommand};
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use crate::ui::kit::{
    composer_shell, icon_button, pill, segment, IconFill, PillSize, SegmentLook, Tone, READING_WIDTH,
};
use crate::ui::menu::menu_card;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::input::{InputEvent, Textarea, TextareaState};
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, App, AppContext, Context, Entity, InteractiveElement, IntoElement, KeyDownEvent,
    MouseDownEvent, ParentElement, StatefulInteractiveElement, Styled, Subscription, Window,
};

pub struct ComposerState {
    pub input: Entity<TextareaState>,
    pub file_suggestions: Vec<String>,
    pub command_suggestions: Vec<SlashCommand>,
    pub mention_query: Option<String>,
    pub slash_query: Option<String>,
    pub model_picker: ModelPickerState,
    pub send_mode: SendMode,
    _sub: Subscription,
}

impl ComposerState {
    pub fn new<V: ComposerHost>(window: &mut Window, cx: &mut Context<V>) -> Self {
        let input = cx.new(|cx| TextareaState::new(window, cx).submit_on_enter(true));
        let input = crate::ui::kit::localize(input, "Message… (@ file, / command)", window, cx);
        let sub = cx.subscribe_in(&input, window, |view, state, event, window, cx| match event {
            InputEvent::Change => {
                let txt = state.read(cx).value().to_string();
                view.on_composer_text_change(&txt, cx);
            }
            InputEvent::PressEnter { shift: false, .. } => {
                let mode = view.composer().send_mode;
                view.on_send_message(mode, window, cx);
            }
            _ => {}
        });
        Self {
            input,
            file_suggestions: Vec::new(),
            command_suggestions: Vec::new(),
            mention_query: None,
            slash_query: None,
            model_picker: ModelPickerState::new(cx),
            send_mode: SendMode::Steer,
            _sub: sub,
        }
    }

    pub fn dismiss_suggestions(&mut self) -> bool {
        let had = !self.file_suggestions.is_empty()
            || !self.command_suggestions.is_empty()
            || self.mention_query.is_some()
            || self.slash_query.is_some();
        self.file_suggestions.clear();
        self.command_suggestions.clear();
        self.mention_query = None;
        self.slash_query = None;
        had
    }

    pub fn text(&self, cx: &App) -> String {
        self.input.read(cx).value().to_string()
    }

    pub fn clear(&mut self, window: &mut Window, cx: &mut App) {
        self.input.update(cx, |s, cx| s.set_value("", window, cx));
        self.file_suggestions.clear();
        self.command_suggestions.clear();
        self.mention_query = None;
        self.slash_query = None;
        self.send_mode = SendMode::Steer;
    }
}

pub fn detect_trigger(text: &str) -> (Option<String>, Option<String>) {
    if let Some(rest) = text.strip_prefix('/') {
        if !rest.contains(char::is_whitespace) {
            return (None, Some(rest.to_string()));
        }
    }
    if let Some(last) = text.split_whitespace().last() {
        if let Some(q) = last.strip_prefix('@') {
            return (Some(q.to_string()), None);
        }
    }
    (None, None)
}

pub fn apply_suggestion(text: &str, trigger: char, replacement: &str) -> String {
    if trigger == '/' && text.starts_with('/') {
        return format!("/{replacement} ");
    }
    if let Some(pos) = text.rfind('@') {
        let mut out = text[..pos].to_string();
        out.push('@');
        out.push_str(replacement);
        out.push(' ');
        return out;
    }
    text.to_string()
}

pub trait ComposerHost: ModelMenuHost {
    fn composer(&self) -> &ComposerState;
    fn composer_mut(&mut self) -> &mut ComposerState;
    fn on_composer_text_change(&mut self, text: &str, cx: &mut Context<Self>);
    fn on_send_message(&mut self, mode: SendMode, window: &mut Window, cx: &mut Context<Self>);
    fn on_interrupt_session(&mut self, cx: &mut Context<Self>);
}

#[allow(clippy::too_many_arguments)]
pub fn render_composer<V: ComposerHost>(
    host: &V,
    settings: &SessionSettings,
    models: &[ModelOption],
    runtime: &str,
    context_tokens: u64,
    session_state: Option<SessionState>,
    env: Option<&EnvironmentLabel>,
    // The session's machine is offline (state 7 of sesiones.md): its name, to say so and block writing.
    offline: Option<&str>,
    footer_width: f32,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let comp = host.composer();
    let is_busy = session_state.is_some_and(SessionState::is_busy);
    let is_queued = session_state == Some(SessionState::Queued);
    let blocked = is_queued || offline.is_some();

    let send_btn = icon_button("send_btn", "send", 32.0, IconFill::Primary, false, c)
        .when(blocked, |d| d.opacity(0.4).cursor_default())
        .when(!blocked, |d| {
            d.on_click(cx.listener(move |v, _, window, cx| {
                let mode = if is_busy { v.composer().send_mode } else { SendMode::Steer };
                v.on_send_message(mode, window, cx);
            }))
        });

    let card = composer_shell(READING_WIDTH, c)
        .px(px(8.0)).pt(px(6.0)).pb(px(8.0)).flex().flex_col()
        .child(Textarea::new(&comp.input).appearance(false).disabled(blocked).h(px(64.0)))
        .child(
            div().flex().items_center().gap(px(8.0)).px(px(4.0))
                .child(icon("plus", 18.0, c.muted))
                .children(is_queued.then(|| {
                    div().id("composer_queued_notice").flex().items_center().gap(px(6.0))
                        .child(pill(tr("Queued"), Tone::Warn, PillSize::Small, c))
                        .child(Label::new(tr("Starts when a slot frees up")).text_color(c.muted))
                        .test_support()
                }))
                .children(offline.map(|name| {
                    div().id("composer_offline_notice").child(Label::new(offline_composer_text(name)).text_color(c.warn)).test_support()
                }))
                .children(is_busy.then(|| {
                    div().flex().items_center().gap(px(4.0))
                        .child(segment("send_mode_steer", tr("Send now (steer)"), comp.send_mode == SendMode::Steer, SegmentLook::Ghost, None)
                            .on_click(cx.listener(|v, _, _, cx| { v.composer_mut().send_mode = SendMode::Steer; cx.notify(); })))
                        .child(segment("send_mode_queue", tr("Send when the turn ends"), comp.send_mode == SendMode::Queue, SegmentLook::Ghost, None)
                            .on_click(cx.listener(|v, _, _, cx| { v.composer_mut().send_mode = SendMode::Queue; cx.notify(); })))
                }))
                .child(div().flex_1())
                .children(is_busy.then(|| {
                    icon_button("interrupt_btn", "stop", 32.0, IconFill::Danger, false, c)
                        .on_click(cx.listener(|v, _, _, cx| v.on_interrupt_session(cx)))
                }))
                .child(send_btn),
        );

    div().relative().px(px(24.0)).pb(px(12.0)).pt(px(8.0)).flex().flex_col().items_center()
        .on_key_down(cx.listener(|v, e: &KeyDownEvent, _, cx| {
            if e.keystroke.key == "escape" && v.composer_mut().dismiss_suggestions() {
                cx.stop_propagation();
                cx.notify();
            }
        }))
        .children(render_suggestions(comp, dark, cx))
        .child(card)
        .child(div().w_full().max_w(px(READING_WIDTH)).pt(px(6.0)).child(render_composer_footer(
            host, settings, models, runtime, context_tokens, env, footer_width, dark, cx,
        )))
}

fn render_suggestions<V: ComposerHost>(
    comp: &ComposerState,
    dark: bool,
    cx: &mut Context<V>,
) -> Option<impl IntoElement> {
    let c = theme_colors(dark);
    if comp.mention_query.is_some() && !comp.file_suggestions.is_empty() {
        return Some(
            menu_card(c)
                .mb(px(6.0))
                .on_mouse_down_out(cx.listener(|v, _: &MouseDownEvent, _, cx| {
                    if v.composer_mut().dismiss_suggestions() {
                        cx.notify();
                    }
                }))
                .children(comp.file_suggestions.iter().take(6).enumerate().map(|(ix, path)| {
                    let p = path.clone();
                    div()
                        .id(("file_sugg", ix))
                        .cursor_pointer()
                        .px(px(8.0))
                        .py(px(4.0))
                        .rounded(px(6.0))
                        .text_color(c.fg)
                        .on_click(cx.listener(move |v, _, window, cx| {
                            let cur = v.composer().text(cx);
                            let next = apply_suggestion(&cur, '@', &p);
                            v.composer().input.update(cx, |s, cx| s.set_value(next, window, cx));
                            v.composer_mut().file_suggestions.clear();
                            cx.notify();
                        }))
                        .child(format!("@{path}"))
                })),
        );
    }
    if comp.slash_query.is_some() && !comp.command_suggestions.is_empty() {
        return Some(
            menu_card(c)
                .mb(px(6.0))
                .on_mouse_down_out(cx.listener(|v, _: &MouseDownEvent, _, cx| {
                    if v.composer_mut().dismiss_suggestions() {
                        cx.notify();
                    }
                }))
                .children(comp.command_suggestions.iter().take(6).enumerate().map(|(ix, cmd)| {
                    let name = cmd.name.clone();
                    div()
                        .id(("cmd_sugg", ix))
                        .cursor_pointer()
                        .px(px(8.0))
                        .py(px(4.0))
                        .rounded(px(6.0))
                        .text_color(c.fg)
                        .on_click(cx.listener(move |v, _, window, cx| {
                            let cur = v.composer().text(cx);
                            let next = apply_suggestion(&cur, '/', &name);
                            v.composer().input.update(cx, |s, cx| s.set_value(next, window, cx));
                            v.composer_mut().command_suggestions.clear();
                            cx.notify();
                        }))
                        .child(format!("/{} — {}", cmd.name, cmd.description))
                })),
        );
    }
    None
}
