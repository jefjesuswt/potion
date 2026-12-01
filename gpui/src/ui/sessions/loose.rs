//! Shared host trait, runtime badge and formatting helpers for loose sessions.
use crate::i18n::tr;
use crate::protocol::loose::{LooseContinueMode, LooseRuntime, LooseSession};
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
    fn on_select_new_loose_runtime(&mut self, runtime: LooseRuntime, cx: &mut Context<Self>);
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
