//! Permissions page after Compose `PermissionsScreen`: what is waiting for you, the default mode
//! per persona and the remembered rules.
use crate::i18n::tr;
use crate::protocol::models::{PermissionDecision, PermissionRequest};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::chat::model_labels::mode_label;
use crate::ui::phase4_layout::{page_header, page_section, setting_row, soon_tag};
use crate::ui::settings::SettingsHost;
use crate::ui::sidebar_state::role_label;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, AnyElement, Context, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled,
};

pub fn render_permissions_area<V: SettingsHost + crate::ui::chat::questions::QuestionsHost>(state: &AppState, cx: &mut Context<V>) -> impl IntoElement {
    let dark = state.dark_mode;
    let c = theme_colors(dark);
    let waiting: Vec<AnyElement> = if state.permissions.is_empty() {
        vec![setting_row(tr("Nothing is waiting for your approval."), None, None, dark)]
    } else {
        state.permissions.iter().map(|p| permission_row(p, state, cx).into_any_element()).collect()
    };
    let modes = state
        .personas
        .iter()
        .map(|p| setting_row(p.name.clone(), Some(role_label(&p.role).into()), Some(div().text_sm().text_color(c.muted).child(mode_label(p.permission_mode)).into_any_element()), dark))
        .collect();

    div()
        .size_full()
        .flex()
        .flex_col()
        .bg(c.bg)
        .text_color(c.fg)
        .child(page_header(tr("Permissions"), None, dark))
        .child(
            div()
                .id("permissions_scroll")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .flex()
                .flex_col()
                .items_center()
                .child(
                    div()
                        .w_full()
                        .max_w(px(760.0))
                        .px(px(24.0))
                        .pt(px(4.0))
                        .pb(px(28.0))
                        .flex()
                        .flex_col()
                        .gap(px(18.0))
                        .child(div().px(px(4.0)).text_sm().text_color(c.muted).child(if state.permissions.is_empty() { tr("No agent is waiting for you") } else { tr("Agents waiting for your answer") }))
                        .child(page_section("Waiting for you", None, waiting, dark))
                        .children(crate::ui::chat::questions::questions_waiting_section(state, dark, cx))
                        .child(page_section("Default mode per persona", Some("New sessions start in this mode. You can change it per session from the chat."), modes, dark))
                        .child(page_section("Remembered rules", Some("\"Always allow\" answers become rules the hub applies by itself."), vec![
                            setting_row(tr("Review and revoke remembered rules"), None, Some(soon_tag(dark)), dark),
                        ], dark)),
                ),
        )
}

fn permission_row<V: SettingsHost>(permission: &PermissionRequest, state: &AppState, cx: &mut Context<V>) -> impl IntoElement + use<V> {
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
        .child(Label::new(format!("{tool}: {}", permission.input_summary)).text_sm())
        .child(
            div()
                .flex()
                .gap(px(6.0))
                .child(
                    Button::new(SharedString::from(format!("settings_allow_{allow_id}")))
                        .primary()
                        .rounded(px(999.0))
                        .label(tr("Allow"))
                        .on_click(cx.listener(move |v, _, _, cx| v.on_respond_permission(allow_id.clone(), PermissionDecision::Allow, cx))),
                )
                .child(
                    Button::new(SharedString::from(format!("settings_deny_{deny_id}")))
                        .ghost()
                        .rounded(px(999.0))
                        .label(tr("Deny"))
                        .text_color(c.err)
                        .on_click(cx.listener(move |v, _, _, cx| v.on_respond_permission(deny_id.clone(), PermissionDecision::Deny, cx))),
                ),
        )
}
