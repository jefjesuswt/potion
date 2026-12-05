//! Shared host trait, runtime badge and formatting helpers for loose sessions.
use crate::i18n::tr;
use crate::protocol::loose::{LooseContinueMode, LooseRuntime, LooseSession};
use crate::protocol::nodes::NodeSummary;
use crate::state::nodes_state::{machine_label, machine_of};
use crate::theme::PotionColors;
use crate::ui::chat::environment_chip::is_no_environment_dir;
use crate::ui::chat::new_chat::folder_name;
use crate::ui::kit::{pill, PillSize, Tone};
use gpui_kit::base::{ObservedElement, TestSupportExt};
use gpui_kit::{Context, Div, InteractiveElement, Stateful};

/// Actions performed from the loose sessions screens (list, read-only view, new loose session).
pub trait LooseSessionsHost: Sized + 'static {
    fn on_refresh_loose_sessions(&mut self, cx: &mut Context<Self>);
    fn on_filter_loose_runtime(&mut self, runtime: Option<LooseRuntime>, cx: &mut Context<Self>);
    /// Filter by machine: a `Machine` key (`""` = the hub's machine) or `None` for all.
    fn on_filter_loose_machine(&mut self, key: Option<String>, cx: &mut Context<Self>);
    fn on_open_loose_session(&mut self, session: LooseSession, cx: &mut Context<Self>);
    fn on_back_to_loose_list(&mut self, cx: &mut Context<Self>);
    fn on_continue_loose_session(
        &mut self,
        runtime: LooseRuntime,
        id: String,
        mode: LooseContinueMode,
        cx: &mut Context<Self>,
    );
    fn on_loose_just_read(&mut self, cx: &mut Context<Self>);
}

/// Runtime badge (`loose_runtime_badge`): "Claude Code", "opencode", or "Antigravity".
pub fn runtime_badge(
    runtime: LooseRuntime,
    size: PillSize,
    c: PotionColors,
) -> ObservedElement<Stateful<Div>> {
    let tone = match runtime {
        LooseRuntime::Claude => Tone::Info,
        LooseRuntime::Opencode => Tone::Ok,
        LooseRuntime::Agy => Tone::Warn,
    };
    pill(runtime.display_name(), tone, size, c)
        .id("loose_runtime_badge")
        .test_support()
}

/// Machine badge of a row or header (`loose_machine`, or `loose_machine_offline` when it's off); `None` with
/// a single machine.
pub fn machine_badge(node_id: Option<&str>, nodes: &[NodeSummary], c: PotionColors) -> Option<ObservedElement<Stateful<Div>>> {
    let label = machine_label(node_id, nodes)?;
    let online = machine_of(node_id, nodes).online;
    let tone = if online { Tone::Neutral } else { Tone::Warn };
    Some(pill(label, tone, PillSize::Small, c).id(if online { "loose_machine" } else { "loose_machine_offline" }).test_support())
}

/// Compact folder label for a loose session, matching the rest of the app.
pub fn short_folder(dir: &str) -> String {
    if is_no_environment_dir(dir) {
        tr("No environment").to_string()
    } else {
        folder_name(dir).to_string()
    }
}

/// Human-friendly display name for a loose persona id (`loose-claude` → "Claude Code").
pub fn loose_persona_label(persona_id: &str) -> Option<&'static str> {
    LooseRuntime::from_persona_id(persona_id).map(LooseRuntime::display_name)
}

/// Who speaks in a chat: the persona's name, the runtime of a loose session («Claude Code»…), or `fallback`.
pub fn agent_name<'a>(
    persona: Option<&'a crate::protocol::persona::PersonaSummary>,
    persona_id: Option<&str>,
    fallback: &'static str,
) -> &'a str {
    persona.map(|p| p.name.as_str()).or_else(|| persona_id.and_then(loose_persona_label)).unwrap_or(fallback)
}
