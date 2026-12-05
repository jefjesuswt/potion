//! "Agent" tab of the right panel: what the session's agent is doing, where, with how much context,
//! its plan, its changes, its tasks, what it published and its MCP servers (docs/features/panel-agente.md).
//! The plan opens here too.
use super::PanelHost;
use crate::protocol::browser::Artifact;
use crate::protocol::connectors::McpConnector;
use crate::i18n::{fill, tr};
use crate::protocol::models::{SessionState, SessionSummary};
use crate::protocol::persona::{ModelOption, PersonaSummary};
use crate::protocol::plan::PlanReview;
use crate::protocol::workspace::WorkspaceChanges;
use crate::state::panel_state::RightPanelTab;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::chat::model_labels::{mode_label, model_label, CONTEXT_WINDOW_TOKENS};
use crate::ui::icons::icon;
use crate::ui::kit::{card, empty_hint, pill, progress, PillSize, Tone};
use crate::ui::plan::status::status_pill;
use crate::ui::sidebar_state::session_state_label;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, AnyElement, Context, Div, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, StatefulInteractiveElement, Styled};

/// Everything the tab shows, borrowed from the app state.
pub struct AgentOverview<'a> {
    pub session: Option<&'a SessionSummary>,
    pub persona: Option<&'a PersonaSummary>,
    pub models: &'a [ModelOption],
    pub context_tokens: u64,
    /// The open session's plan, if its agent presented one.
    pub plan: Option<&'a PlanReview>,
    pub changes: Option<&'a WorkspaceChanges>,
    pub running_tasks: usize,
    /// Artifacts this session published, newest first.
    pub outputs: Vec<&'a Artifact>,
    /// MCP servers of the session's last start (empty until it starts).
    pub connectors: &'a [McpConnector],
    /// The session's plan and subagents (docs/features/plan-y-subagentes.md).
    pub crew: Option<&'a crate::protocol::crew::SessionCrew>,
}

/// What the tab asks of its view beyond the panel: open one of the session's outputs.
pub trait AgentHost: Sized + 'static {
    fn on_open_output(&mut self, project_dir: String, name: String, cx: &mut Context<Self>);
}

pub fn render_agent_panel<V: PanelHost>(o: &AgentOverview, dark: bool, cx: &mut Context<V>) -> AnyElement {
    let c = theme_colors(dark);
    let Some(session) = o.session else {
        return div().p(px(18.0)).child(empty_hint(tr("Open a session to see what its agent is doing."), c)).into_any_element();
    };
    let name = o
        .persona
        .map(|p| p.name.as_str())
        .or_else(|| session.loose_runtime().map(|r| r.display_name()))
        .unwrap_or(tr("Assistant"))
        .to_string();
    let percent = (o.context_tokens * 100 / CONTEXT_WINDOW_TOKENS).min(100);
    let state_badge: AnyElement = if session.state == SessionState::Queued {
        pill(tr("Queued"), Tone::Warn, PillSize::Small, c).into_any_element()
    } else {
        let color = match session.state {
            SessionState::WaitingPermission => c.warn,
            SessionState::Error => c.err,
            _ => c.muted,
        };
        Label::new(session_state_label(session.state)).text_color(color).into_any_element()
    };
    let queued_hint = (session.state == SessionState::Queued)
        .then(|| div().pl(px(30.0)).text_color(c.muted).child(tr("Starts when a slot frees up")));
    div()
        .id("agent_panel_scroll")
        .flex_1()
        .min_h_0()
        .overflow_y_scroll()
        .px(px(18.0))
        .py(px(14.0))
        .flex()
        .flex_col()
        .child(section(tr("Now"), c).child(row("user", SharedString::from(name), Some(state_badge), c)).children(queued_hint).children(session.preview.clone().map(|p| {
            // One paragraph: line_clamp counts wrapped lines but a blank line between paragraphs breaks the clip.
            let p = p.split_whitespace().collect::<Vec<_>>().join(" ");
            div().pl(px(30.0)).text_color(c.muted).line_clamp(3).text_ellipsis().child(p)
        })))
        .child(
            section(tr("Environment"), c)
                .child(row("folder", short_dir(&session.project_dir).into(), None, c))
                .children(o.changes.and_then(|ch| ch.branch.clone()).map(|b| row("repo", b.into(), None, c)))
                .child(row("layers", model_label(&session.model, o.models).into(), Some(Label::new(mode_label(session.permission_mode)).text_color(c.muted).into_any_element()), c)),
        )
        .child(section(tr("Context"), c).child(if o.context_tokens == 0 {
            row("brain", tr("Measured when the first turn ends").into(), None, c)
        } else {
            row("brain", SharedString::from(fill(tr("{} tokens"), &[&o.context_tokens.to_string()])), Some(meter(percent, c)), c)
        }))
        .child(section(tr("Plan"), c).child(plan_row(o.plan, c, cx)))
        .child(section(tr("Changes"), c).child(changes_row(o.changes, c, cx)))
        .child(section(tr("Tasks"), c).child(
            row("queue", SharedString::from(fill(tr("{} running"), &[&o.running_tasks.to_string()])), None, c)
                .id("agent_tasks_row")
                .cursor_pointer()
                .on_click(cx.listener(|v, _, _, cx| v.on_select_panel_tab(RightPanelTab::Terminal, cx))),
        ))
        .children(super::agent_crew::crew_sections(o.crew, o.models, dark, c, |title| section(title, c)))
        .child(section(tr("Outputs"), c).children(output_rows(&o.outputs, c, cx)))
        .child(section(tr("Connectors"), c).children(connector_rows(o.connectors, c)))
        .into_any_element()
}

/// One row per published artifact (title and latest version); a click opens it in the viewer.
fn output_rows<V: PanelHost>(outputs: &[&Artifact], c: PotionColors, cx: &mut Context<V>) -> Vec<AnyElement> {
    if outputs.is_empty() {
        return vec![row("image", tr("No outputs yet").into(), None, c).id("agent_outputs_empty").test_support().into_any_element()];
    }
    outputs
        .iter()
        .map(|a| {
            let (dir, name) = (a.project_dir.clone(), a.name.clone());
            let version = Label::new(SharedString::from(format!("v{}", a.latest))).text_color(c.muted).into_any_element();
            row("image", a.title.clone().into(), Some(version), c)
                .id(SharedString::from(format!("agent_output_{}", a.name)))
                .cursor_pointer()
                .hover(move |d| d.text_color(c.info))
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_output(dir.clone(), name.clone(), cx)))
                .test_support()
                .into_any_element()
        })
        .collect()
}

/// One row per MCP server, with its state as a pill.
fn connector_rows(connectors: &[McpConnector], c: PotionColors) -> Vec<AnyElement> {
    if connectors.is_empty() {
        return vec![row("plug", tr("Listed when the session starts").into(), None, c).id("agent_connectors_empty").test_support().into_any_element()];
    }
    connectors
        .iter()
        .map(|m| {
            let (label, tone) = connector_status(&m.status);
            row("plug", connector_label(&m.name).into(), Some(pill(label, tone, PillSize::Small, c).into_any_element()), c)
                .id(SharedString::from(format!("agent_connector_{}", m.name)))
                .test_support()
                .into_any_element()
        })
        .collect()
}

/// A plugin's server goes by its own name: `plugin:slack:slack` → `slack`.
pub fn connector_label(name: &str) -> String {
    match name.strip_prefix("plugin:") {
        Some(rest) => rest.rsplit(':').next().unwrap_or(rest).to_string(),
        None => name.to_string(),
    }
}

/// The runtime's status word as a label and a tone; unknown words go as they came.
pub fn connector_status(status: &str) -> (SharedString, Tone) {
    match status {
        "connected" => (tr("Connected").into(), Tone::Ok),
        "failed" => (tr("Failed").into(), Tone::Err),
        "needs-auth" => (tr("Needs sign-in").into(), Tone::Warn),
        "pending" => (tr("Connecting…").into(), Tone::Neutral),
        "disabled" => (tr("Off").into(), Tone::Neutral),
        other => (SharedString::from(other.to_string()), Tone::Neutral),
    }
}

/// Section with a title and a divider above (like Claude Code's side panel).
fn section(title: &'static str, c: PotionColors) -> Div {
    div().py(px(12.0)).border_b_1().border_color(c.border).flex().flex_col().gap(px(8.0)).child(Label::new(title).font_weight(FontWeight::MEDIUM))
}

/// Icon, label and an optional value on the right.
fn row(glyph: &'static str, label: SharedString, trailing: Option<AnyElement>, c: PotionColors) -> Div {
    div()
        .flex()
        .items_center()
        .gap(px(12.0))
        .py(px(2.0))
        .child(icon(glyph, 18.0, c.muted))
        .child(div().flex_1().min_w_0().truncate().text_color(c.fg).child(label))
        .children(trailing)
}

fn meter(percent: u64, c: PotionColors) -> AnyElement {
    div()
        .flex()
        .items_center()
        .gap(px(8.0))
        .child(Label::new(SharedString::from(format!("{percent} %"))).text_color(c.muted))
        .child(progress(percent as f32 / 100.0, 36.0, 6.0, c.info, c))
        .into_any_element()
}

fn plan_row<V: PanelHost>(plan: Option<&PlanReview>, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let Some(plan) = plan else {
        return row("map", tr("No plan yet").into(), None, c).into_any_element();
    };
    let id = plan.id.clone();
    let meta = fill(tr("v{} · {} comments"), &[&plan.latest_version().to_string(), &plan.comments.len().to_string()]);
    card(c.surface2, 12.0, 10.0, false, c)
        .id("agent_plan_row")
        .cursor_pointer()
        .hover(move |d| d.bg(c.surface3))
        .gap(px(6.0))
        .child(div().flex().items_center().gap(px(10.0)).child(icon("map", 18.0, c.fg)).child(div().flex_1().min_w_0().font_weight(FontWeight::MEDIUM).line_clamp(2).child(plan.title.clone())).child(icon("chevron-right", 16.0, c.muted)))
        .child(div().pl(px(28.0)).flex().items_center().gap(px(8.0)).child(status_pill(plan, c)).child(div().text_color(c.muted).child(meta)))
        .on_click(cx.listener(move |v, _, _, cx| v.on_open_plan(id.clone(), cx)))
        .into_any_element()
}

fn changes_row<V: PanelHost>(changes: Option<&WorkspaceChanges>, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    let (added, removed, files) = changes.map_or((0, 0, 0), |ch| (ch.files.iter().map(|f| f.added).sum::<u32>(), ch.files.iter().map(|f| f.removed).sum::<u32>(), ch.files.len()));
    let stats = div()
        .flex()
        .gap(px(6.0))
        .child(Label::new(SharedString::from(format!("+{added}"))).text_color(c.ok))
        .child(Label::new(SharedString::from(format!("−{removed}"))).text_color(c.err))
        .into_any_element();
    row("diff", SharedString::from(fill(tr("{} files"), &[&files.to_string()])), Some(stats), c)
        .id("agent_changes_row")
        .cursor_pointer()
        .when(changes.is_none(), |d| d.opacity(0.7))
        .on_click(cx.listener(|v, _, _, cx| v.on_select_panel_tab(RightPanelTab::Changes, cx)))
        .into_any_element()
}

/// `~/…/potion` style: the last two path parts.
fn short_dir(dir: &str) -> String {
    let parts: Vec<&str> = dir.trim_end_matches('/').rsplit('/').take(2).collect();
    match parts.as_slice() {
        [last, parent] => format!("{last} · …/{parent}"),
        [last] => last.to_string(),
        _ => dir.to_string(),
    }
}
