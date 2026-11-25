use crate::protocol::models::{PermissionDecision, PermissionRequest};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::phase4_inputs::Phase4Inputs;
use crate::ui::phase4_layout::section;
use crate::ui::settings_pairing::pairing_section;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::Textarea;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, Window,
};

pub trait SettingsHost: Sized + 'static {
    fn settings_inputs(&self) -> &Phase4Inputs;
    fn on_save_user(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_refresh_pairing(&mut self, cx: &mut Context<Self>);
    fn on_pair(&mut self, window: &mut Window, cx: &mut Context<Self>);
    fn on_respond_permission(
        &mut self,
        request_id: String,
        decision: PermissionDecision,
        cx: &mut Context<Self>,
    );
}

pub fn render_settings_area<V: SettingsHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let inputs = host.settings_inputs();

    let mut permission_rows = Vec::with_capacity(state.permissions.len());
    for permission in &state.permissions {
        permission_rows.push(permission_row(host, permission, state, cx));
    }

    div()
        .size_full()
        .bg(c.bg)
        .text_color(c.fg)
        .child(
            div()
                .id("settings_scroll")
                .size_full()
                .overflow_y_scroll()
                .p(px(16.0))
                .flex()
                .flex_col()
                .gap(px(16.0))
                .child(
                    section("About you (USER.md)", state.dark_mode)
                        .child(
                            Label::new(
                                "Todas las personas leen esto: quién eres y qué prefieres.",
                            )
                            .text_color(c.muted),
                        )
                        .child(Textarea::new(&inputs.user_profile))
                        .child(
                            Button::new("user_save")
                                .primary()
                                .label("Guardar")
                                .on_click(cx.listener(|view, _, window, cx| {
                                    view.on_save_user(window, cx);
                                })),
                        ),
                )
                .child(
                    section("Permisos pendientes", state.dark_mode).child(
                        if permission_rows.is_empty() {
                            div()
                                .id("settings_permissions_empty")
                                .child(Label::new("No pending permissions."))
                                .into_any_element()
                        } else {
                            div()
                                .id("settings_permissions")
                                .flex()
                                .flex_col()
                                .gap(px(6.0))
                                .children(permission_rows)
                                .into_any_element()
                        },
                    ),
                )
                .child(pairing_section(host, state, cx)),
        )
}

fn permission_row<V: SettingsHost>(
    _host: &V,
    permission: &PermissionRequest,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(state.dark_mode);
    let allow_id = permission.request_id.clone();
    let deny_id = permission.request_id.clone();
    let tool = permission
        .display_name
        .as_deref()
        .unwrap_or(&permission.tool_name);

    div()
        .id(SharedString::from(format!(
            "settings_permission_{}",
            permission.request_id
        )))
        .flex()
        .flex_col()
        .gap(px(4.0))
        .p(px(10.0))
        .rounded(px(10.0))
        .bg(c.warn_bg)
        .child(Label::new(format!("{tool}: {}", permission.input_summary)))
        .child(
            div()
                .flex()
                .gap(px(6.0))
                .child(
                    Button::new(SharedString::from(format!(
                        "settings_allow_{}",
                        allow_id
                    )))
                    .primary()
                    .label("Permitir")
                    .on_click(cx.listener(move |view, _, _, cx| {
                        view.on_respond_permission(
                            allow_id.clone(),
                            PermissionDecision::Allow,
                            cx,
                        );
                    })),
                )
                .child(
                    Button::new(SharedString::from(format!("settings_deny_{}", deny_id)))
                        .danger()
                        .label("Denegar")
                        .on_click(cx.listener(move |view, _, _, cx| {
                            view.on_respond_permission(
                                deny_id.clone(),
                                PermissionDecision::Deny,
                                cx,
                            );
                        })),
                ),
        )
}


