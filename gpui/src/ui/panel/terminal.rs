use crate::i18n::tr;
use super::ansi::{keystroke_to_ansi, vt_color};
use crate::protocol::terminal::TaskStatus;
use crate::state::panel_state::PanelState;
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, rgb, Context, FocusHandle, FontWeight, Hsla, InteractiveElement, IntoElement,
    KeyDownEvent, ParentElement, StatefulInteractiveElement, Styled,
};

pub trait TerminalHost: Sized + 'static {
    fn terminal_focus(&self) -> &FocusHandle;
    fn on_terminal_restart(&mut self, cx: &mut Context<Self>);
    fn on_terminal_input(&mut self, data: String, cx: &mut Context<Self>);
    fn on_stop_task(&mut self, session_id: String, task_id: String, cx: &mut Context<Self>);
}

pub fn render_terminal_panel<V: TerminalHost>(
    host: &V,
    panel: &PanelState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let screen = panel.parser.screen();
    let (rows, cols) = screen.size();
    let (cur_r, cur_c) = screen.cursor_position();
    let show_cursor = !screen.hide_cursor() && !panel.terminal_ended;
    let app_cursor = screen.application_cursor();

    let default_fg: u32 = 0xEDEEF1;
    let default_bg: u32 = 0x0B0C0E;

    let mut row_elems = Vec::with_capacity(usize::from(rows.get()));
    for r in 0..rows.get() {
        let mut line_cells = Vec::new();
        let mut run_text = String::new();
        let mut run_style: Option<(Hsla, Hsla, bool)> = None;
        let flush_run = |cells: &mut Vec<gpui_kit::AnyElement>, text: &mut String, style: Option<(Hsla, Hsla, bool)>| {
            if let Some((fg, bg, bold)) = style {
                let mut span = div().text_xs().text_color(fg).bg(bg);
                if bold {
                    span = span.font_weight(FontWeight::BOLD);
                }
                cells.push(span.child(Label::new(std::mem::take(text))).into_any_element());
            }
        };
        for col in 0..cols.get() {
            let Some(cell) = screen.cell(r, col) else { continue };
            if cell.is_wide_continuation() {
                continue;
            }
            let ch = if cell.has_contents() { cell.contents() } else { " " };
            let is_cur = show_cursor && r == cur_r && col == cur_c;
            let (mut fg, mut bg) = (
                vt_color(cell.fgcolor(), default_fg),
                vt_color(cell.bgcolor(), default_bg),
            );
            if cell.inverse() || is_cur {
                std::mem::swap(&mut fg, &mut bg);
            }
            let style = (fg, bg, cell.bold());
            if run_style.as_ref() == Some(&style) {
                run_text.push_str(ch);
            } else {
                flush_run(&mut line_cells, &mut run_text, run_style);
                run_style = Some(style);
                run_text.push_str(ch);
            }
        }
        flush_run(&mut line_cells, &mut run_text, run_style);
        row_elems.push(
            div()
                .flex()
                .flex_row()
                .h(px(16.0))
                .items_center()
                .children(line_cells),
        );
    }

    let notice = panel
        .terminal_error
        .as_deref()
        .map(|e| (e.to_string(), "Retry"))
        .or_else(|| panel.terminal_ended.then(|| ("Shell exited.".to_string(), "New shell")));

    let term_bg: Hsla = rgb(default_bg).into();

    div()
        .flex_1()
        .min_h_0()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .p(px(10.0))
        .child(
            div()
                .id("shell_terminal")
                .track_focus(host.terminal_focus())
                .on_click(cx.listener(|v, _, window, cx| {
                    v.terminal_focus().focus(window, cx);
                }))
                .on_key_down(cx.listener(move |v, ev: &KeyDownEvent, _, cx| {
                    if let Some(seq) = keystroke_to_ansi(&ev.keystroke, app_cursor) {
                        v.on_terminal_input(seq, cx);
                    }
                }))
                .relative()
                .flex_1()
                .min_h_0()
                .overflow_hidden()
                .rounded(px(10.0))
                .bg(term_bg)
                .border_1()
                .border_color(c.border)
                .p(px(8.0))
                .font_family(crate::theme::FONT_TERMINAL)
                .flex()
                .flex_col()
                .children(row_elems)
                .children(notice.map(|(msg, btn_lbl)| {
                    div()
                        .absolute()
                        .bottom(px(8.0))
                        .left(px(8.0))
                        .right(px(8.0))
                        .px(px(10.0))
                        .py(px(6.0))
                        .rounded(px(8.0))
                        .bg(c.surface2)
                        .border_1()
                        .border_color(c.border)
                        .flex()
                        .items_center()
                        .justify_between()
                        .child(div().text_xs().text_color(c.fg).child(Label::new(msg)))
                        .child(
                            Button::new("terminal_restart")
                                .primary()
                                .label(btn_lbl)
                                .on_click(cx.listener(|v, _, _, cx| v.on_terminal_restart(cx))),
                        )
                })),
        )
        .children(render_task_output(panel, dark, cx))
}

fn render_task_output<V: TerminalHost>(
    panel: &PanelState,
    dark: bool,
    cx: &mut Context<V>,
) -> Option<impl IntoElement> {
    let (sid, tid) = panel.selected_task.as_ref()?;
    let task = panel
        .tasks
        .iter()
        .find(|t| &t.session_id == sid && &t.task_id == tid)?;
    let c = theme_colors(dark);
    let running = task.status == TaskStatus::Running;
    let body = panel
        .task_output
        .as_ref()
        .map(|o| o.output.as_str())
        .unwrap_or(if running { tr("Loading output…") } else { tr("No output captured.") });
    let sid_stop = sid.clone();
    let tid_stop = tid.clone();

    Some(
        div()
            .id("task_output")
            .max_h(px(200.0))
            .p(px(10.0))
            .rounded(px(10.0))
            .bg(c.surface2)
            .border_1()
            .border_color(c.border)
            .flex()
            .flex_col()
            .gap(px(6.0))
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).truncate().child(task.description.clone()))
                    .children(running.then(|| {
                        Button::new("stop_task_btn")
                            .danger()
                            .label("Detener")
                            .on_click(cx.listener(move |v, _, _, cx| {
                                v.on_stop_task(sid_stop.clone(), tid_stop.clone(), cx);
                            }))
                    })),
            )
            .child(
                div()
                    .id("task_output_scroll")
                    .flex_1()
                    .overflow_y_scroll()
                    .font_family(crate::theme::FONT_MONO)
                    .text_xs()
                    .text_color(c.muted)
                    .child(Label::new(body.to_string())),
            ),
    )
}
