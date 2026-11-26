use crate::i18n::tr;
use super::model_menu::{render_composer_footer, ModelMenuHost, ModelPickerState};
use crate::protocol::models::SessionSettings;
use crate::protocol::persona::{ModelOption, SlashCommand};
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use gpui_kit::component::input::{InputEvent, Textarea, TextareaState};
use gpui_kit::{
    div, px, App, AppContext, Context, Entity, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled, Subscription, Window,
};

pub struct ComposerState {
    pub input: Entity<TextareaState>,
    pub file_suggestions: Vec<String>,
    pub command_suggestions: Vec<SlashCommand>,
    pub mention_query: Option<String>,
    pub slash_query: Option<String>,
    pub model_picker: ModelPickerState,
    _sub: Subscription,
}

impl ComposerState {
    pub fn new<V: ComposerHost>(window: &mut Window, cx: &mut Context<V>) -> Self {
        let input = cx.new(|cx| TextareaState::new(window, cx).placeholder(tr("Message… (@ file, / command)")));
        let sub = cx.subscribe_in(&input, window, |view, state, event, window, cx| match event {
            InputEvent::Change => {
                let txt = state.read(cx).value().to_string();
                view.on_composer_text_change(&txt, cx);
            }
            InputEvent::PressEnter { shift: false, .. } => {
                view.on_send_message(window, cx);
            }
            _ => {}
        });
        Self {
            input,
            file_suggestions: Vec::new(),
            command_suggestions: Vec::new(),
            mention_query: None,
            slash_query: None,
            model_picker: ModelPickerState::default(),
            _sub: sub,
        }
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
    fn on_send_message(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_interrupt_session(&mut self, cx: &mut Context<Self>);
}

#[allow(clippy::too_many_arguments)]
pub fn render_composer<V: ComposerHost>(
    host: &V,
    settings: &SessionSettings,
    models: &[ModelOption],
    runtime: &str,
    context_tokens: u64,
    is_busy: bool,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let comp = host.composer();

    let round = |id: &'static str, glyph: &'static str, bg: gpui_kit::Hsla, fg: gpui_kit::Hsla| {
        div()
            .id(id)
            .size(px(32.0))
            .flex_none()
            .rounded_full()
            .bg(bg)
            .cursor_pointer()
            .flex()
            .items_center()
            .justify_center()
            .child(icon(glyph, 16.0, fg))
    };
    let card = div()
        .w_full()
        .max_w(px(860.0))
        .rounded(px(20.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .px(px(8.0))
        .pt(px(6.0))
        .pb(px(8.0))
        .flex()
        .flex_col()
        .child(Textarea::new(&comp.input).appearance(false).h(px(64.0)))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .px(px(4.0))
                .child(icon("plus", 18.0, c.muted))
                .child(div().flex_1())
                .children(is_busy.then(|| {
                    round("interrupt_btn", "stop", c.err_bg, c.err).on_click(cx.listener(|v, _, _, cx| v.on_interrupt_session(cx)))
                }))
                .child(
                    round("send_btn", "send", c.primary, c.on_primary)
                        .on_click(cx.listener(|v, _, window, cx| v.on_send_message(window, cx))),
                ),
        );

    div()
        .relative()
        .px(px(24.0))
        .pb(px(12.0))
        .pt(px(8.0))
        .flex()
        .flex_col()
        .items_center()
        .children(render_suggestions(comp, dark, cx))
        .child(card)
        .child(div().w_full().max_w(px(860.0)).pt(px(6.0)).child(render_composer_footer(
            host,
            settings,
            models,
            runtime,
            context_tokens,
            dark,
            cx,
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
            div()
                .mb(px(6.0))
                .p(px(6.0))
                .rounded(px(10.0))
                .bg(c.surface2)
                .border_1()
                .border_color(c.border)
                .flex()
                .flex_col()
                .gap(px(2.0))
                .children(comp.file_suggestions.iter().take(6).enumerate().map(|(ix, path)| {
                    let p = path.clone();
                    div()
                        .id(("file_sugg", ix))
                        .cursor_pointer()
                        .px(px(8.0))
                        .py(px(4.0))
                        .rounded(px(6.0))
                        .text_xs()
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
            div()
                .mb(px(6.0))
                .p(px(6.0))
                .rounded(px(10.0))
                .bg(c.surface2)
                .border_1()
                .border_color(c.border)
                .flex()
                .flex_col()
                .gap(px(2.0))
                .children(comp.command_suggestions.iter().take(6).enumerate().map(|(ix, cmd)| {
                    let name = cmd.name.clone();
                    div()
                        .id(("cmd_sugg", ix))
                        .cursor_pointer()
                        .px(px(8.0))
                        .py(px(4.0))
                        .rounded(px(6.0))
                        .text_xs()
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
