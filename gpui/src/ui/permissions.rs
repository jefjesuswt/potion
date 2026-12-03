//! Permissions page after Compose `PermissionsScreen`: what is waiting for you, the default mode
//! per persona and the remembered rules.
use crate::i18n::tr;
use crate::protocol::models::{PermissionDecision, PermissionRequest};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::chat::model_labels::mode_label;
use crate::ui::kit::{empty_hint, page, page_header, page_scroll, page_section, pill_button, setting_row, soon_tag, PillVariant};
use crate::ui::sidebar_state::role_label;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, AnyElement, Context, InteractiveElement, IntoElement, ParentElement, SharedString,
    Styled,
};

/// Answers a pending permission, from the chat card or the Permissions page.
pub trait PermissionReplyHost: Sized + 'static {
    /// `remember` keeps the rule for the rest of the session.
    fn on_respond_permission(&mut self, request_id: String, decision: PermissionDecision, remember: bool, cx: &mut Context<Self>);
}

pub fn render_permissions_area<V: PermissionReplyHost + crate::ui::chat::questions::QuestionsHost>(state: &AppState, cx: &mut Context<V>) -> impl IntoElement {
    let dark = state.dark_mode;
    let c = theme_colors(dark);
    let waiting: Vec<AnyElement> = if state.permissions.is_empty() {
        vec![div().py(px(14.0)).child(empty_hint(tr("Nothing is waiting for your approval."), c)).into_any_element()]
    } else {
        state.permissions.iter().map(|p| permission_row(p, state, cx).into_any_element()).collect()
    };
    let modes = state
        .personas
        .iter()
        .map(|p| setting_row(p.name.clone(), Some(role_label(&p.role).into()), Some(div().text_color(c.muted).child(mode_label(p.permission_mode)).into_any_element()), c))
        .collect();

    page(c)
        .child(page_header(tr("Permissions"), None, c))
        .child(
            page_scroll("permissions_scroll").child(
                div().w_full().flex().flex_col()
                    .px(px(24.0))
                    .pt(px(4.0))
                    .pb(px(28.0))
                    .gap(px(18.0))
                    .child(div().px(px(4.0)).text_color(c.muted).child(if state.permissions.is_empty() { tr("No agent is waiting for you") } else { tr("Agents waiting for your answer") }))
                    .child(page_section("Waiting for you", None, waiting, c))
                    .children(crate::ui::chat::questions::questions_waiting_section(state, dark, cx))
                    .child(page_section("Default mode per persona", Some("New sessions start in this mode. You can change it per session from the chat."), modes, c))
                    .child(page_section("Remembered rules", Some("\"Always allow\" answers become rules the hub applies by itself."), vec![
                        setting_row(tr("Review and revoke remembered rules"), None, Some(soon_tag(c).into_any_element()), c),
                    ], c)),
            ),
        )
}

fn permission_row<V: PermissionReplyHost>(permission: &PermissionRequest, state: &AppState, cx: &mut Context<V>) -> impl IntoElement + use<V> {
    let c = theme_colors(state.dark_mode);
    let allow_id = permission.request_id.clone();
    let deny_id = permission.request_id.clone();
    let tool = permission.display_name.as_deref().unwrap_or(&permission.tool_name);

    div()
        .id(SharedString::from(format!("settings_permission_{}", permission.request_id)))
        .py(px(12.0))
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(Label::new(format!("{tool}: {}", permission.input_summary)))
        .child(
            div()
                .flex()
                .gap(px(6.0))
                .child(
                    pill_button(SharedString::from(format!("settings_allow_{allow_id}")), tr("Allow"), PillVariant::Primary)
                        .on_click(cx.listener(move |v, _, _, cx| v.on_respond_permission(allow_id.clone(), PermissionDecision::Allow, false, cx))),
                )
                .child(
                    // Ghost with the error colour, not `Danger`: the outlined tint is too loud next to Allow.
                    pill_button(SharedString::from(format!("settings_deny_{deny_id}")), tr("Deny"), PillVariant::Ghost)
                        .text_color(c.err)
                        .on_click(cx.listener(move |v, _, _, cx| v.on_respond_permission(deny_id.clone(), PermissionDecision::Deny, false, cx))),
                ),
        )
}
