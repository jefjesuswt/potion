//! "Progress" and "Subagents" of the Agent tab (docs/features/plan-y-subagentes.md), and the texts the
//! band above the composer shares with them. The texts are pure functions, tested on their own.
use crate::i18n::{fill, tr, tr_in};
use crate::protocol::crew::{CrewAgent, CrewAgentStatus, CrewPhase, CrewPlan, SessionCrew};
use crate::protocol::persona::ModelOption;
use crate::state::session_activity::WorkKind;
use crate::theme::PotionColors;
use crate::ui::chat::model_labels::{model_label, CONTEXT_WINDOW_TOKENS};
use crate::ui::kit::{progress, Tone};
use crate::ui::mascot::{animated_mascot, palette, MascotLook, MascotState, Outfit};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, AnyElement, Div, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

const MASCOT_PX: f32 = 28.0;

pub fn phase_label(phase: CrewPhase) -> &'static str {
    tr_in("crew", match phase {
        CrewPhase::Plan => "Plan",
        CrewPhase::Design => "Design",
        CrewPhase::Delegate => "Delegate",
        CrewPhase::Review => "Review",
        CrewPhase::Close => "Close",
    })
}

/// "2/5 tasks".
pub fn count_label(plan: &CrewPlan) -> String {
    fill(tr("{}/{} tasks"), &[&plan.done.to_string(), &plan.total.to_string()])
}

/// "3 agents" / "1 agent".
pub fn agents_label(n: usize) -> String {
    if n == 1 { tr("1 agent").to_string() } else { fill(tr("{} agents"), &[&n.to_string()]) }
}

/// "35 s", "1 min 35 s", "2 min", "1 h 5 min".
pub fn duration_label(ms: u64) -> String {
    let s = ms / 1000;
    match s {
        0..=59 => format!("{s} s"),
        60..=3599 if s % 60 == 0 => format!("{} min", s / 60),
        60..=3599 => format!("{} min {} s", s / 60, s % 60),
        _ => format!("{} h {} min", s / 3600, (s % 3600) / 60),
    }
}

/// "41.2k tokens", "900 tokens".
pub fn tokens_label(n: u64) -> String {
    let n = if n >= 1000 { format!("{:.1}k", n as f64 / 1000.0).replace(".0k", "k") } else { n.to_string() };
    fill(tr_in("crew", "{} tokens"), &[&n])
}

/// "34 % context".
pub fn context_label(tokens: u64) -> String {
    fill(tr("{} % context"), &[&(tokens * 100 / CONTEXT_WINDOW_TOKENS).min(100).to_string()])
}

/// The row's status line (contract states 5–7).
pub fn status_line(a: &CrewAgent) -> String {
    match a.status {
        CrewAgentStatus::Running => match (a.step_done, a.step_total) {
            (Some(done), Some(total)) => {
                let steps = format!("{done}/{total}");
                a.step_note.as_deref().filter(|n| !n.is_empty()).map_or(steps.clone(), |n| format!("{steps} · {n}"))
            }
            _ if a.context_tokens == 0 => tr("Starting…").to_string(),
            _ => tr_in("crew", "Running").to_string(),
        },
        CrewAgentStatus::Done => format!("{} · {} · {}", tr_in("crew", "Done"), duration_label(a.duration_ms), tokens_label(a.tokens)),
        CrewAgentStatus::Failed => tr("Failed").to_string(),
        CrewAgentStatus::Stopped => tr_in("crew", "Stopped").to_string(),
    }
}

/// "Sonnet 5.5" for `claude-sonnet-5-5` too.
pub fn crew_model_label(model: &str, models: &[ModelOption]) -> String {
    let label = model_label(model, models);
    let Some(rest) = model.strip_prefix("claude-").filter(|_| label == model) else { return label };
    let mut parts = rest.split('-');
    let family = parts.next().unwrap_or_default();
    let version: Vec<&str> = parts.take_while(|p| p.chars().all(|c| c.is_ascii_digit())).collect();
    let mut name = family[..1].to_uppercase() + &family[1..];
    if !version.is_empty() {
        name = format!("{name} {}", version.join("."));
    }
    name
}

/// The "Progress" and "Subagents" sections, each in the tab's `section` frame.
pub fn crew_sections(crew: Option<&SessionCrew>, models: &[ModelOption], dark: bool, c: PotionColors, section: impl Fn(&'static str) -> Div) -> [AnyElement; 2] {
    let plan = crew.and_then(|cr| cr.plan.as_ref());
    let agents = crew.map_or(&[][..], |cr| cr.agents.as_slice());
    [
        section(tr("Progress")).child(plan_body(plan, c)).into_any_element(),
        section(tr("Subagents")).children(agent_rows(agents, models, dark, c)).into_any_element(),
    ]
}

fn plan_body(plan: Option<&CrewPlan>, c: PotionColors) -> AnyElement {
    let Some(plan) = plan else {
        return div().id("crew_plan_empty").text_color(c.muted).child(tr("No plan reported")).test_support().into_any_element();
    };
    let ratio = if plan.total == 0 { 0.0 } else { plan.done as f32 / plan.total as f32 };
    let (phase, tone) = if plan.finished { (tr_in("crew", "Done"), Tone::Ok) } else { (phase_label(plan.phase), Tone::Info) };
    div()
        .id("crew_plan")
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(div().flex().items_center().gap(px(8.0)).child(div().flex_1().min_w_0().truncate().child(plan.title.clone()))
            .child(crate::ui::kit::pill(phase, tone, crate::ui::kit::PillSize::Small, c)))
        .child(div().flex().items_center().gap(px(8.0)).child(progress(if plan.finished { 1.0 } else { ratio }, 120.0, 6.0, if plan.finished { c.ok } else { c.info }, c))
            .child(Label::new(SharedString::from(count_label(plan))).text_color(c.muted)))
        .children(plan.tasks.iter().enumerate().map(|(i, t)| {
            div()
                .id(SharedString::from(format!("crew_task_{}", i + 1)))
                .flex()
                .gap(px(8.0))
                .child(div().w(px(18.0)).text_color(c.muted).child(format!("{}.", i + 1)))
                .child(div().flex_1().min_w_0().truncate().child(t.title.clone()))
                .test_support()
        }))
        .test_support()
        .into_any_element()
}

fn agent_rows(agents: &[CrewAgent], models: &[ModelOption], dark: bool, c: PotionColors) -> Vec<AnyElement> {
    if agents.is_empty() {
        return vec![div().id("crew_agents_empty").text_color(c.muted).child(tr("No subagents yet")).test_support().into_any_element()];
    }
    agents.iter().map(|a| agent_row(a, models, dark, c)).collect()
}

fn agent_row(a: &CrewAgent, models: &[ModelOption], dark: bool, c: PotionColors) -> AnyElement {
    let state = match a.status {
        CrewAgentStatus::Running => MascotState::Working(WorkKind::Running),
        CrewAgentStatus::Done => MascotState::Done,
        CrewAgentStatus::Failed => MascotState::Error,
        CrewAgentStatus::Stopped => MascotState::Stopped,
    };
    let meta: Vec<String> = [
        a.model.as_deref().map(|m| crew_model_label(m, models)),
        (a.status == CrewAgentStatus::Running && a.context_tokens > 0).then(|| context_label(a.context_tokens)),
    ]
    .into_iter()
    .flatten()
    .collect();
    let mascot = animated_mascot(format!("crew:{}", a.id), "subagent", &look_for(&a.kind), MASCOT_PX, dark, state);
    div()
        .id(SharedString::from(format!("crew_agent_{}", a.id)))
        .flex()
        .gap(px(10.0))
        .py(px(4.0))
        .child(mascot)
        .child(
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap(px(2.0))
                .child(div().flex().gap(px(6.0)).child(div().flex_1().min_w_0().truncate().child(a.description.clone()))
                    .child(Label::new(SharedString::from(a.kind.clone())).text_color(c.muted)))
                .child(Label::new(SharedString::from(status_line(a))).text_color(match a.status {
                    CrewAgentStatus::Failed => c.err,
                    CrewAgentStatus::Done => c.ok,
                    _ => c.fg,
                }))
                .children((!meta.is_empty()).then(|| Label::new(SharedString::from(meta.join(" · "))).text_color(c.muted))),
        )
        .test_support()
        .into_any_element()
}

/// Each subagent type gets a steady colour, so the same kind of helper always looks the same.
fn look_for(kind: &str) -> MascotLook {
    let colors = palette();
    let hash = kind.bytes().fold(0u32, |h, b| h.wrapping_mul(31).wrapping_add(b as u32));
    MascotLook {
        shape: "circle".into(),
        color: colors[hash as usize % colors.len()].id.into(),
        primary: false,
        outfit: Outfit::default(),
    }
}
