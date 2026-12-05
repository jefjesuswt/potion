//! The band above the composer (docs/features/plan-y-subagentes.md, states 2, 3 and 8): the plan's title,
//! phase and progress, and a button with the number of subagents that opens their detail in the Agent tab.
use super::header::ChatHeaderHost;
use crate::protocol::crew::SessionCrew;
use crate::state::panel_state::RightPanelTab;
use crate::theme::theme_colors;
use crate::ui::kit::{pill, pill_button, progress, PillSize, PillVariant, Tone, READING_WIDTH};
use crate::ui::panel::agent_crew::{agents_label, count_label, phase_label};
use crate::i18n::{tr, tr_in};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, AnyElement, Context, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

/// The band, or nothing when the session has neither a plan nor subagents (state 1).
pub fn render_crew_band<V: ChatHeaderHost>(crew: Option<&SessionCrew>, dark: bool, cx: &mut Context<V>) -> Option<AnyElement> {
    let crew = crew.filter(|cr| cr.is_visible())?;
    let c = theme_colors(dark);
    let head: AnyElement = match crew.plan.as_ref() {
        Some(plan) => {
            let ratio = if plan.finished || plan.total == 0 { f32::from(plan.finished) } else { plan.done as f32 / plan.total as f32 };
            let (phase, tone) = if plan.finished { (tr_in("crew", "Done"), Tone::Ok) } else { (phase_label(plan.phase), Tone::Info) };
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .items_center()
                .gap(px(10.0))
                .child(div().id("crew_band_title").min_w_0().truncate().child(Label::new(SharedString::from(plan.title.clone()))).test_support())
                .child(div().id("crew_band_phase").child(pill(phase, tone, PillSize::Small, c)).test_support())
                .child(progress(ratio, 96.0, 6.0, if plan.finished { c.ok } else { c.info }, c))
                .child(div().id("crew_band_count").child(Label::new(SharedString::from(count_label(plan))).text_color(c.muted)).test_support())
                .into_any_element()
        }
        None => div().flex_1().child(Label::new(tr("Subagents")).text_color(c.muted)).into_any_element(),
    };
    let agents = (!crew.agents.is_empty()).then(|| {
        pill_button("crew_band_agents", agents_label(crew.agents.len()), PillVariant::Ghost).on_click(cx.listener(|v, _, _, cx| {
            if v.panel_tab() != RightPanelTab::Agent {
                v.on_toggle_panel_tab(RightPanelTab::Agent, cx);
            }
        }))
    });
    let band = div()
        .id("crew_band")
        .w_full()
        .max_w(px(READING_WIDTH))
        .flex()
        .items_center()
        .gap(px(10.0))
        .px(px(14.0))
        .py(px(6.0))
        .rounded(px(12.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .child(head)
        .children(agents)
        .test_support();
    Some(div().px(px(24.0)).pb(px(8.0)).flex().justify_center().child(band).into_any_element())
}
