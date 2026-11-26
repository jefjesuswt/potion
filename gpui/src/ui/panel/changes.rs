use crate::i18n::tr;
use crate::state::panel_state::PanelState;
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

pub trait ChangesHost: Sized + 'static {
    fn on_refresh_changes(&mut self, cx: &mut Context<Self>);
    fn on_select_diff(&mut self, path: String, cx: &mut Context<Self>);
}

pub fn render_changes_panel<V: ChangesHost>(
    panel: &PanelState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let Some(changes) = panel.changes.as_ref() else {
        return div()
            .flex_1()
            .p(px(14.0))
            .flex()
            .flex_col()
            .gap(px(8.0))
            .child(div().text_xs().text_color(c.muted).child(tr("No changes loaded for this session.")))
            .child(
                Button::new("refresh_changes_btn")
                    .ghost()
                    .label(tr("Refresh changes"))
                    .on_click(cx.listener(|v, _, _, cx| v.on_refresh_changes(cx))),
            )
            .into_any_element();
    };

    let branch_label = changes
        .branch
        .as_deref()
        .map(|b| format!("Rama: {b}"))
        .unwrap_or_else(|| if changes.is_git { "Git".into() } else { tr("Not a git repo").into() });

    div()
        .flex_1()
        .min_h_0()
        .flex()
        .flex_col()
        .child(
            div()
                .px(px(12.0))
                .py(px(8.0))
                .border_b_1()
                .border_color(c.border)
                .flex()
                .items_center()
                .justify_between()
                .child(div().text_xs().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(branch_label))
                .child(
                    Button::new("refresh_changes_btn")
                        .ghost()
                        .label("Refrescar")
                        .on_click(cx.listener(|v, _, _, cx| v.on_refresh_changes(cx))),
                ),
        )
        .child(
            div()
                .id("changes_list_scroll")
                .max_h(px(220.0))
                .overflow_y_scroll()
                .p(px(8.0))
                .flex()
                .flex_col()
                .gap(px(4.0))
                .children(changes.files.is_empty().then(|| {
                    div().px(px(8.0)).py(px(8.0)).text_xs().text_color(c.muted).child(tr("No modified files."))
                }))
                .children(changes.files.iter().enumerate().map(|(ix, f)| {
                    let path = f.path.clone();
                    let selected = panel.selected_diff_path.as_deref() == Some(f.path.as_str());
                    div()
                        .id(("changed_file", ix))
                        .cursor_pointer()
                        .px(px(8.0))
                        .py(px(6.0))
                        .rounded(px(8.0))
                        .bg(if selected { c.surface3 } else { c.surface })
                        .flex()
                        .items_center()
                        .justify_between()
                        .gap(px(8.0))
                        .on_click(cx.listener(move |v, _, _, cx| v.on_select_diff(path.clone(), cx)))
                        .child(div().flex_1().min_w_0().text_xs().text_color(c.fg).truncate().child(format!("{}  {}", f.status, f.path)))
                        .child(div().text_xs().text_color(c.muted).child(format!("+{} -{}", f.added, f.removed)))
                })),
        )
        .child(render_diff_viewer(panel, dark))
        .into_any_element()
}

fn render_diff_viewer(panel: &PanelState, dark: bool) -> impl IntoElement {
    let c = theme_colors(dark);
    let lines: Vec<String> = panel
        .diff_text
        .as_deref()
        .unwrap_or("")
        .lines()
        .map(ToString::to_string)
        .collect();

    div()
        .id("diff_viewer_scroll")
        .flex_1()
        .min_h_0()
        .overflow_y_scroll()
        .border_t_1()
        .border_color(c.border)
        .bg(c.bg)
        .p(px(10.0))
        .font_family(crate::theme::FONT_MONO)
        .flex()
        .flex_col()
        .gap(px(1.0))
        .children(panel.diff_text.is_none().then(|| {
            div().text_xs().text_color(c.muted).child(tr("Pick a file to see its diff."))
        }))
        .children(lines.into_iter().map(|line| {
            let color = if line.starts_with('+') && !line.starts_with("+++") {
                c.ok
            } else if line.starts_with('-') && !line.starts_with("---") {
                c.err
            } else if line.starts_with("@@") {
                c.info
            } else {
                c.fg
            };
            div().text_xs().text_color(color).child(line)
        }))
}
