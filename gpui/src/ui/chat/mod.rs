pub mod composer;
pub mod crew_band;
pub mod environment_chip;
pub mod feed;
pub mod header;
pub mod model_labels;
pub mod model_menu;
pub mod new_chat;
pub mod permission_row;
pub mod question_block;
pub mod question_inputs;
pub mod questions;
pub mod reading;
pub mod stick_to_bottom;
pub mod system_messages;
pub(crate) mod tool_rows;

#[cfg(test)]
mod environment_chip_test;

#[cfg(test)]
mod questions_test;

#[cfg(test)]
mod model_menu_test;

#[cfg(test)]
mod new_chat_test;

#[cfg(test)]
mod send_modes_test;

#[cfg(test)]
mod stick_to_bottom_test;

#[cfg(test)]
mod system_messages_test;

use crate::protocol::models::{PermissionMode, PermissionRequest, SessionSettings, SessionSummary};
use crate::protocol::persona::{ModelOption, PersonaSummary, CLAUDE};
use crate::protocol::plan::PlanReview;
use crate::protocol::workspace::WorkspaceChanges;
use crate::ui::plan::card::render_plan_card;
use crate::ui::plan::PlanCardHost;
use crate::state::session_activity::SessionActivity;
use crate::state::transcript::Transcript;
use gpui_kit::{div, px, Context, IntoElement, ParentElement, Styled};

pub trait ChatHost:
    feed::ChatFeedHost
    + composer::ComposerHost
    + header::ChatHeaderHost
    + new_chat::NewChatHost
    + PlanCardHost
    + questions::QuestionsHost
{
}
impl<
        T: feed::ChatFeedHost
            + composer::ComposerHost
            + header::ChatHeaderHost
            + new_chat::NewChatHost
            + PlanCardHost
            + questions::QuestionsHost,
    > ChatHost for T
{
}

#[allow(clippy::too_many_arguments)]
pub fn render_chat_area<V: ChatHost>(
    host: &V,
    session: Option<&SessionSummary>,
    persona: Option<&PersonaSummary>,
    transcript: Option<&Transcript>,
    activity: Option<SessionActivity>,
    permissions: &[PermissionRequest],
    plan: Option<&PlanReview>,
    crew: Option<&crate::protocol::crew::SessionCrew>,
    questions: questions::QuestionCards,
    new_chat: new_chat::NewChatDraft<'_>,
    changes: Option<&WorkspaceChanges>,
    footer_width: f32,
    models: &[ModelOption],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let settings = session
        .map(|s| SessionSettings {
            model: s.model.clone(),
            effort: s.effort,
            permission_mode: s.permission_mode,
        })
        .or_else(|| new_chat.settings.cloned())
        .or_else(|| {
            persona.map(|p| SessionSettings {
                model: p.model.clone(),
                effort: p.effort,
                permission_mode: p.permission_mode,
            })
        })
        .unwrap_or(SessionSettings {
            model: "sonnet".to_string(),
            effort: None,
            permission_mode: PermissionMode::Default,
        });

    let runtime = session
        .and_then(|s| s.effective_runtime())
        .or_else(|| persona.map(|p| p.runtime.as_str()))
        .unwrap_or(CLAUDE);
    let context_tokens = transcript.map(|t| t.context_tokens()).unwrap_or(0);
    let session_state = session.map(|s| s.state);
    // A session on a machine that is off can be read, not written (state 7 of sesiones.md).
    let offline = session
        .filter(|s| s.node_id.is_some())
        .map(|s| crate::state::nodes_state::machine_of(s.node_id.as_deref(), host.nodes()))
        .filter(|m| !m.online)
        .map(|m| m.name);
    let project_dir = session.map(|s| s.project_dir.as_str()).or(new_chat.project_dir);
    let matching_changes = session.and_then(|s| {
        changes.filter(|ch| ch.project_dir == s.project_dir)
    });
    let env = environment_chip::environment_label(project_dir, matching_changes);

    let body = match (session, persona) {
        (None, Some(p)) => new_chat::render_new_chat_welcome(p, &new_chat, dark, cx).into_any_element(),
        _ => feed::render_chat_feed(
            host,
            session,
            persona,
            transcript,
            activity,
            permissions,
            questions,
            dark,
            cx,
        )
        .into_any_element(),
    };

    div()
        .flex_1()
        .h_full()
        .min_w_0()
        .flex()
        .flex_col()
        .child(body)
        // The session's plan (docs/features/plan-review.md), just above the composer.
        .children(plan.map(|p| div().px(px(24.0)).pb(px(8.0)).flex().justify_center().child(render_plan_card(p, dark, cx))))
        // The plan's progress and the subagents (docs/features/plan-y-subagentes.md).
        .children(crew_band::render_crew_band(crew, dark, cx))
        .child(composer::render_composer(
            host,
            &settings,
            models,
            runtime,
            context_tokens,
            session_state,
            Some(&env),
            offline.as_deref(),
            footer_width,
            dark,
            cx,
        ))
}
