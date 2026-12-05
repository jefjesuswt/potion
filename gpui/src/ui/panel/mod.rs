pub mod agent;
pub mod agent_crew;
pub mod ansi;
pub mod browser;
pub mod browser_input;
pub mod changes;
pub mod environment;
pub mod screen;
pub mod terminal;

#[cfg(test)]
mod agent_test;
#[cfg(test)]
mod agent_crew_test;
#[cfg(test)]
mod browser_test;
#[cfg(test)]
mod panel_test;

use crate::state::panel_state::{PanelState, RightPanelTab};
use agent::{render_agent_panel, AgentOverview};
use crate::ui::plan::PlanCardHost;
use crate::theme::theme_colors;
use gpui_kit::{div, Context, IntoElement, ParentElement, Styled};

pub trait PanelHost:
    changes::ChangesHost + environment::EnvironmentHost + terminal::TerminalHost + PlanCardHost + browser::BrowserHost + agent::AgentHost
{
    fn on_select_panel_tab(&mut self, tab: RightPanelTab, cx: &mut Context<Self>);
}

/// The right panel's body only: the navbar icons above it choose what it shows (and close it).
pub fn render_right_panel<V: PanelHost>(
    host: &V,
    panel: &PanelState,
    agent: &AgentOverview,
    plan_document: Option<gpui_kit::AnyElement>,
    session_dir: Option<&str>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let body = match panel.tab {
        RightPanelTab::Changes => changes::render_changes_panel(panel, dark, cx).into_any_element(),
        RightPanelTab::Environment => {
            environment::render_environment_panel(panel, session_dir, dark, cx).into_any_element()
        }
        RightPanelTab::Terminal => {
            terminal::render_terminal_panel(host, panel, dark, cx).into_any_element()
        }
        RightPanelTab::Agent => plan_document.unwrap_or_else(|| render_agent_panel(agent, dark, cx)),
        RightPanelTab::Browser => browser::render_browser_panel(host, &panel.browser, dark, cx).into_any_element(),
        RightPanelTab::Closed => div().into_any_element(),
    };

    div().size_full().bg(c.surface).border_l_1().border_color(c.border).flex().flex_col().child(body)
}
