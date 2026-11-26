pub mod ansi;
pub mod browser;
pub mod browser_input;
pub mod changes;
pub mod environment;
pub mod terminal;

#[cfg(test)]
mod browser_test;
#[cfg(test)]
mod panel_test;

use crate::state::panel_state::{PanelState, RightPanelTab};
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::{div, px, Context, IntoElement, ParentElement, Styled};

pub trait PanelHost:
    changes::ChangesHost + environment::EnvironmentHost + terminal::TerminalHost + browser::BrowserHost
{
    fn on_select_panel_tab(&mut self, tab: RightPanelTab, cx: &mut Context<Self>);
}

pub fn render_right_panel<V: PanelHost>(
    host: &V,
    panel: &PanelState,
    session_dir: Option<&str>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);

    let tabs = [
        (RightPanelTab::Changes, "tab_changes", "Cambios"),
        (RightPanelTab::Environment, "tab_env", "Entorno"),
        (RightPanelTab::Terminal, "tab_term", "Terminal"),
        (RightPanelTab::Browser, "tab_browser", crate::i18n::tr("Browser")),
    ];

    let body = match panel.tab {
        RightPanelTab::Changes => changes::render_changes_panel(panel, dark, cx).into_any_element(),
        RightPanelTab::Environment => {
            environment::render_environment_panel(panel, session_dir, dark, cx).into_any_element()
        }
        RightPanelTab::Terminal => {
            terminal::render_terminal_panel(host, panel, dark, cx).into_any_element()
        }
        RightPanelTab::Browser => browser::render_browser_panel(host, &panel.browser, dark, cx).into_any_element(),
        RightPanelTab::Closed => div().into_any_element(),
    };

    div()
        .size_full()
        .bg(c.surface)
        .border_l_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .child(
            div()
                .px(px(8.0))
                .py(px(6.0))
                .border_b_1()
                .border_color(c.border)
                .flex()
                .items_center()
                .justify_between()
                .child(
                    div().flex().items_center().gap(px(4.0)).children(tabs.into_iter().map(
                        |(tab, id, label)| {
                            let active = panel.tab == tab;
                            let btn = Button::new(id).label(label);
                            let btn = if active { btn.primary() } else { btn.ghost() };
                            btn.on_click(cx.listener(move |v, _, _, cx| v.on_select_panel_tab(tab, cx)))
                        },
                    )),
                )
                .child(
                    Button::new("close_right_panel")
                        .ghost()
                        .label("✕")
                        .on_click(cx.listener(|v, _, _, cx| {
                            v.on_select_panel_tab(RightPanelTab::Closed, cx);
                        })),
                ),
        )
        .child(body)
}
