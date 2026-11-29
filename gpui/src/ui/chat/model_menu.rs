use super::environment_chip::{render_environment_chip, should_use_compact_env, EnvironmentLabel};
use super::model_labels::{
    build_model_rows, effort_label, mode_label, model_label, runtime_modes, ModelMenuRow,
    CONTEXT_WINDOW_TOKENS,
};
use crate::protocol::models::{EffortLevel, SessionSettings};
use crate::protocol::persona::{ModelOption, CLAUDE};
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, ScrollHandle,
    StatefulInteractiveElement, Styled,
};

#[derive(Debug, Clone)]
pub struct ModelPickerState {
    pub model_open: bool,
    pub mode_open: bool,
    pub effort_page: bool,
    pub scroll_handle: ScrollHandle,
}

impl Default for ModelPickerState {
    fn default() -> Self {
        Self {
            model_open: false,
            mode_open: false,
            effort_page: false,
            scroll_handle: ScrollHandle::new(),
        }
    }
}

pub trait ModelMenuHost: Sized + 'static {
    fn model_picker(&self) -> &ModelPickerState;
    fn model_picker_mut(&mut self) -> &mut ModelPickerState;
    fn on_settings_change(&mut self, next: SessionSettings, cx: &mut Context<Self>);
}

#[allow(clippy::too_many_arguments)]
pub fn render_composer_footer<V: ModelMenuHost>(
    host: &V,
    settings: &SessionSettings,
    models: &[ModelOption],
    runtime: &str,
    context_tokens: u64,
    env: Option<&EnvironmentLabel>,
    footer_width: f32,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let picker = host.model_picker();
    let (rows, selected_idx, efforts) = build_model_rows(settings, models, runtime);
    let model_text = model_label(&settings.model, models);
    let chip_label = if efforts.is_empty() {
        model_text
    } else {
        format!("{model_text} {}", effort_label(settings.effort))
    };
    let mode_text = runtime_modes(runtime)
        .iter()
        .find(|(m, _, _)| *m == settings.permission_mode)
        .map(|(_, l, _)| (*l).to_string())
        .unwrap_or_else(|| mode_label(settings.permission_mode).to_string());
    let ctx_pct = ((context_tokens as f64 / CONTEXT_WINDOW_TOKENS as f64) * 100.0).min(100.0) as u64;
    let right_est = ((chip_label.chars().count() + mode_text.chars().count()) as f32) * 7.2 + 125.0;
    let icon_only = env.is_some_and(|e| should_use_compact_env(footer_width, e, right_est));

    let right_controls = div()
        .flex_none()
        .flex()
        .items_center()
        .gap(px(6.0))
        .child(
            Button::new("model_effort_btn")
                .ghost()
                .label(chip_label)
                .on_click(cx.listener(move |view, _, _, cx| {
                    let p = view.model_picker_mut();
                    p.model_open = !p.model_open;
                    p.mode_open = false;
                    p.effort_page = false;
                    if p.model_open {
                        if let Some(ix) = selected_idx {
                            p.scroll_handle.scroll_to_item(ix);
                        }
                    }
                    cx.notify();
                })),
        )
        .child(
            Button::new("permission_mode_btn")
                .ghost()
                .label(mode_text)
                .on_click(cx.listener(|view, _, _, cx| {
                    let p = view.model_picker_mut();
                    p.mode_open = !p.mode_open;
                    p.model_open = false;
                    cx.notify();
                })),
        )
        .child(div().flex_none().text_xs().text_color(c.muted).child(format!("{ctx_pct}% ctx")));

    div()
        .relative()
        .w_full()
        .flex()
        .items_center()
        .justify_between()
        .gap(px(8.0))
        .pt(px(6.0))
        .child(
            div()
                .min_w_0()
                .flex_1()
                .flex()
                .items_center()
                .children(env.map(|e| render_environment_chip(e, icon_only, c))),
        )
        .child(right_controls)
        .children(picker.model_open.then(|| render_model_popup(picker, settings, &rows, &efforts, runtime, dark, cx)))
        .children(picker.mode_open.then(|| render_mode_popup(settings, runtime, dark, cx)))
}

fn render_model_popup<V: ModelMenuHost>(
    picker: &ModelPickerState,
    settings: &SessionSettings,
    rows: &[ModelMenuRow],
    efforts: &[EffortLevel],
    runtime: &str,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let container = div()
        .id("model_menu_popup")
        .absolute()
        .bottom(px(36.0))
        .right(px(64.0))
        .w(px(296.0))
        .max_h(px(360.0))
        .overflow_y_scroll()
        .track_scroll(&picker.scroll_handle)
        .p(px(6.0))
        .rounded(px(14.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .gap(px(2.0));

    if !picker.effort_page {
        container.children(rows.iter().enumerate().map(|(ix, row)| render_model_row(ix, row, settings, efforts, dark, cx)))
    } else {
        render_effort_page(container, settings, efforts, runtime, dark, cx)
    }
}

fn render_model_row<V: ModelMenuHost>(
    ix: usize,
    row: &ModelMenuRow,
    settings: &SessionSettings,
    efforts: &[EffortLevel],
    dark: bool,
    cx: &mut Context<V>,
) -> gpui_kit::AnyElement {
    let c = theme_colors(dark);
    match row {
        ModelMenuRow::EffortEntry => {
            let enabled = !efforts.is_empty();
            let label = if enabled { format!("Effort: {}", effort_label(settings.effort)) } else { "Effort: Not supported".into() };
            let d = div().id(("effort_entry", ix)).px(px(8.0)).py(px(6.0)).rounded(px(8.0)).text_xs().text_color(if enabled { c.fg } else { c.muted });
            if enabled {
                d.cursor_pointer().on_click(cx.listener(|v, _, _, cx| {
                    v.model_picker_mut().effort_page = true;
                    cx.notify();
                })).child(label).into_any_element()
            } else {
                d.child(label).into_any_element()
            }
        }
        ModelMenuRow::Divider => div().h(px(1.0)).my(px(3.0)).bg(c.border).into_any_element(),
        ModelMenuRow::Title(t) => div().px(px(8.0)).py(px(4.0)).text_xs().text_color(c.muted).child(t.clone()).into_any_element(),
        ModelMenuRow::Option(m) => {
            let selected = m.value == settings.model;
            let next = SessionSettings {
                model: m.value.clone(),
                effort: settings.effort.filter(|e| m.efforts.contains(e)),
                permission_mode: settings.permission_mode,
            };
            div()
                .id(("model_opt", ix))
                .cursor_pointer()
                .px(px(8.0))
                .py(px(6.0))
                .rounded(px(8.0))
                .bg(if selected { c.surface3 } else { c.surface2 })
                .flex()
                .items_center()
                .justify_between()
                .on_click(cx.listener(move |v, _, _, cx| {
                    v.model_picker_mut().model_open = false;
                    v.on_settings_change(next.clone(), cx);
                }))
                .child(div().text_xs().font_weight(if selected { FontWeight::SEMIBOLD } else { FontWeight::NORMAL }).text_color(c.fg).child(m.display_name.clone()))
                .children(selected.then(|| div().id(("model_selected", ix)).text_xs().text_color(c.ok).child("✓")))
                .into_any_element()
        }
    }
}

fn render_effort_page<V: ModelMenuHost>(
    container: gpui_kit::Stateful<gpui_kit::Div>,
    settings: &SessionSettings,
    efforts: &[EffortLevel],
    runtime: &str,
    dark: bool,
    cx: &mut Context<V>,
) -> gpui_kit::Stateful<gpui_kit::Div> {
    let c = theme_colors(dark);
    let reset = SessionSettings { model: settings.model.clone(), effort: None, permission_mode: settings.permission_mode };
    container
        .child(div().id("effort_back").cursor_pointer().px(px(8.0)).py(px(6.0)).text_xs().text_color(c.muted).on_click(cx.listener(|v, _, _, cx| {
            v.model_picker_mut().effort_page = false;
            cx.notify();
        })).child("‹ Effort"))
        .child(div().id("effort_default").cursor_pointer().px(px(8.0)).py(px(6.0)).rounded(px(8.0)).text_xs().text_color(c.fg).on_click(cx.listener(move |v, _, _, cx| {
            v.model_picker_mut().model_open = false;
            v.model_picker_mut().effort_page = false;
            v.on_settings_change(reset.clone(), cx);
        })).child(if settings.effort.is_none() { "Persona default ✓" } else { "Persona default" }))
        .children(efforts.iter().copied().enumerate().map(|(ix, e)| {
            let selected = settings.effort == Some(e);
            let next = SessionSettings { model: settings.model.clone(), effort: Some(e), permission_mode: settings.permission_mode };
            let suffix = if runtime == CLAUDE && e == EffortLevel::Medium { " (Recommended)" } else { "" };
            div()
                .id(("effort_opt", ix))
                .cursor_pointer()
                .px(px(8.0))
                .py(px(6.0))
                .rounded(px(8.0))
                .bg(if selected { c.surface3 } else { c.surface2 })
                .text_xs()
                .text_color(c.fg)
                .on_click(cx.listener(move |v, _, _, cx| {
                    v.model_picker_mut().model_open = false;
                    v.model_picker_mut().effort_page = false;
                    v.on_settings_change(next.clone(), cx);
                }))
                .child(format!("{}{suffix}{}", effort_label(Some(e)), if selected { " ✓" } else { "" }))
        }))
}

fn render_mode_popup<V: ModelMenuHost>(
    settings: &SessionSettings,
    runtime: &str,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .id("mode_menu_popup")
        .absolute()
        .bottom(px(36.0))
        .right(px(0.0))
        .w(px(260.0))
        .p(px(6.0))
        .rounded(px(14.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .gap(px(2.0))
        .children(runtime_modes(runtime).iter().enumerate().map(|(ix, (m, lbl, hint))| {
            let selected = settings.permission_mode == *m;
            let next = SessionSettings { model: settings.model.clone(), effort: settings.effort, permission_mode: *m };
            div()
                .id(("mode_opt", ix))
                .cursor_pointer()
                .px(px(8.0))
                .py(px(6.0))
                .rounded(px(8.0))
                .bg(if selected { c.surface3 } else { c.surface2 })
                .on_click(cx.listener(move |v, _, _, cx| {
                    v.model_picker_mut().mode_open = false;
                    v.on_settings_change(next.clone(), cx);
                }))
                .child(div().text_xs().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(format!("{lbl}{}", if selected { " ✓" } else { "" })))
                .child(div().text_xs().text_color(c.muted).child(*hint))
        }))
}
