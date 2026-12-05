//! Settings → Hub: "Local services" section (`docs/features/servicios-locales.md`).
use crate::client::ConnectionState;
use crate::i18n::{fill, tr};
use crate::protocol::search::{SearchControlAction, SearchServiceState};
use crate::services::hub_launcher::parse_ws_host_port;
use crate::ui::settings::SettingsPage;
use crate::state::services_state::HubOp;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::kit::{
    empty_hint, loading, page_section, pill, pill_button, text_tooltip, PillSize, PillVariant, Tone,
};
use gpui_kit::component::label::Label;
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    SharedString, StatefulInteractiveElement, Styled,
};

/// Settings → Hub: start, stop and restart the local hub and the search service.
pub trait LocalServicesHost: Sized + 'static {
    fn on_start_hub(&mut self, cx: &mut Context<Self>);
    fn on_stop_hub(&mut self, cx: &mut Context<Self>);
    fn on_restart_hub(&mut self, cx: &mut Context<Self>);
    fn on_control_search(&mut self, action: SearchControlAction, cx: &mut Context<Self>);
    /// «Check»: `deploy.check`.
    fn on_check_update(&mut self, cx: &mut Context<Self>);
    /// «Update»: `deploy.start`.
    fn on_start_update(&mut self, cx: &mut Context<Self>);
}

pub fn local_services_section<V: LocalServicesHost>(
    state: &SettingsPage,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let mut rows = vec![
        hub_row(state, c, cx).into_any_element(),
        searxng_row(state, c, cx).into_any_element(),
    ];
    if let Some(err) = state.services.error.as_ref() {
        rows.push(
            div()
                .pb(px(10.0))
                .child(Label::new(err.clone()).id("services_error").text_color(c.err))
                .into_any_element(),
        );
    }
    page_section(
        "Local services",
        Some("Closing the app keeps local services running."),
        rows,
        c,
    )
}

pub(crate) fn service_row(
    title: impl Into<SharedString>,
    status_pill: Option<AnyElement>,
    subtitle: Option<AnyElement>,
    actions: Vec<AnyElement>,
    top_border: bool,
    c: PotionColors,
) -> impl IntoElement {
    let mut row = div()
        .w_full()
        .py(px(14.0))
        .flex()
        .items_center()
        .gap(px(16.0));
    if top_border {
        row = row.border_t_1().border_color(c.border);
    }
    row.child(
        div()
            .flex_1()
            .min_w_0()
            .flex()
            .flex_col()
            .gap(px(4.0))
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    .child(Label::new(title.into()).font_weight(FontWeight::MEDIUM))
                    .children(status_pill),
            )
            .children(subtitle),
    )
    .child(div().flex().items_center().gap(px(6.0)).children(actions))
}

fn hub_status_pill(state: &SettingsPage, c: PotionColors) -> AnyElement {
    let (label, tone) = match state.services.hub_op {
        Some(HubOp::Restarting) => (tr("Restarting…"), Tone::Warn),
        Some(HubOp::Starting) => (tr("Starting"), Tone::Warn),
        Some(HubOp::Stopping) => (tr("Stopping…"), Tone::Warn),
        None => match &state.connection {
            ConnectionState::Connected { .. } => (tr("Running"), Tone::Ok),
            ConnectionState::Connecting { .. } => (tr("Starting"), Tone::Warn),
            ConnectionState::Disconnected { .. }
            | ConnectionState::NotPaired
            | ConnectionState::Unauthorized => (tr("Stopped"), Tone::Neutral),
        },
    };
    pill(label, tone, PillSize::Small, c).into_any_element()
}

/// Returns `(display_meta, protocol_tooltip)` for the Hub service row.
/// Shows `"Potion <potionVersion> · :<port>"` with protocol in tooltip when available; falls back to `"v<hubVersion>"`.
pub fn hub_meta(state: &SettingsPage) -> (Option<String>, Option<String>) {
    let (version, tooltip) = match &state.connection {
        ConnectionState::Connected {
            hub_version,
            potion_version,
        } => match potion_version.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(pv) => (
                Some(format!("Potion {pv}")),
                Some(fill(tr("Protocol v{}"), &[hub_version])),
            ),
            None => (Some(format!("v{hub_version}")), None),
        },
        _ => (None, None),
    };
    let endpoint = state.services.endpoint_url.as_deref().and_then(|url| {
        let (host, port) = parse_ws_host_port(url);
        port.map(|p| format!(":{p}"))
            .or_else(|| (!host.is_empty()).then_some(host))
    });
    let text = match (version, endpoint) {
        (Some(v), Some(e)) => Some(format!("{v} · {e}")),
        (Some(v), None) => Some(v),
        (None, Some(e)) => Some(e),
        (None, None) => None,
    };
    (text, tooltip)
}

fn hub_row<V: LocalServicesHost>(
    state: &SettingsPage,
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let (meta_text, protocol_tip) = hub_meta(state);
    let subtitle = meta_text.map(|meta| {
        div()
            .id("service_hub_meta_wrap")
            .when_some(protocol_tip, |d, tip| {
                d.tooltip(text_tooltip("service_hub_protocol_tip", tip, c))
            })
            .child(
                Label::new(meta)
                    .id("service_hub_meta")
                    .text_color(c.muted),
            )
            .into_any_element()
    });
    let mut actions = Vec::new();
    if state.services.can_control_hub() && state.services.hub_op.is_none() {
        match &state.connection {
            ConnectionState::Connected { .. } => {
                actions.push(
                    pill_button("service_hub_restart", tr("Restart"), PillVariant::Outline)
                        .small()
                        .on_click(cx.listener(|v, _, _, cx| v.on_restart_hub(cx)))
                        .into_any_element(),
                );
                actions.push(
                    pill_button("service_hub_stop", tr("Stop"), PillVariant::Danger)
                        .small()
                        .on_click(cx.listener(|v, _, _, cx| v.on_stop_hub(cx)))
                        .into_any_element(),
                );
            }
            ConnectionState::Disconnected { .. }
            | ConnectionState::NotPaired
            | ConnectionState::Unauthorized => {
                actions.push(
                    pill_button("service_hub_start", tr("Start"), PillVariant::Primary)
                        .small()
                        .on_click(cx.listener(|v, _, _, cx| v.on_start_hub(cx)))
                        .into_any_element(),
                );
            }
            ConnectionState::Connecting { .. } => {}
        }
    }
    service_row(
        tr("Hub"),
        Some(hub_status_pill(state, c)),
        subtitle,
        actions,
        false,
        c,
    )
}

fn searxng_row<V: LocalServicesHost>(
    state: &SettingsPage,
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let connected = matches!(state.connection, ConnectionState::Connected { .. });
    let busy = state.services.search_busy;

    let (status_pill, subtitle, actions): (Option<AnyElement>, Option<AnyElement>, Vec<AnyElement>) =
        if !connected {
            (
                Some(pill(tr("Unknown"), Tone::Neutral, PillSize::Small, c).into_any_element()),
                Some(empty_hint(tr("Connect to the hub to inspect SearXNG."), c).into_any_element()),
                Vec::new(),
            )
        } else {
            match state.services.search.as_ref() {
                Some(status) => match status.state {
                    SearchServiceState::Running => {
                        let btns = vec![
                            pill_button("service_search_restart", tr("Restart"), PillVariant::Outline)
                                .small()
                                .disabled(busy)
                                .on_click(cx.listener(|v, _, _, cx| {
                                    v.on_control_search(SearchControlAction::Restart, cx)
                                }))
                                .into_any_element(),
                            pill_button("service_search_stop", tr("Stop"), PillVariant::Danger)
                                .small()
                                .disabled(busy)
                                .on_click(cx.listener(|v, _, _, cx| {
                                    v.on_control_search(SearchControlAction::Stop, cx)
                                }))
                                .into_any_element(),
                        ];
                        (
                            Some(pill(tr("Running"), Tone::Ok, PillSize::Small, c).into_any_element()),
                            Some(
                                Label::new(status.url.clone())
                                    .id("service_search_url")
                                    .text_color(c.muted)
                                    .into_any_element(),
                            ),
                            btns,
                        )
                    }
                    SearchServiceState::Stopped => {
                        let btns = vec![pill_button("service_search_start", tr("Start"), PillVariant::Primary)
                            .small()
                            .disabled(busy)
                            .on_click(cx.listener(|v, _, _, cx| {
                                v.on_control_search(SearchControlAction::Start, cx)
                            }))
                            .into_any_element()];
                        (
                            Some(pill(tr("Stopped"), Tone::Neutral, PillSize::Small, c).into_any_element()),
                            Some(
                                Label::new(status.url.clone())
                                    .id("service_search_url")
                                    .text_color(c.muted)
                                    .into_any_element(),
                            ),
                            btns,
                        )
                    }
                    SearchServiceState::NotInstalled => (
                        Some(
                            pill(tr("Not installed"), Tone::Neutral, PillSize::Small, c)
                                .into_any_element(),
                        ),
                        Some(
                            empty_hint(tr("Run SearXNG with Podman as `searxng`"), c)
                                .id("service_search_note")
                                .into_any_element(),
                        ),
                        Vec::new(),
                    ),
                },
                None => (None, Some(loading(None, c).into_any_element()), Vec::new()),
            }
        };

    service_row("SearXNG", status_pill, subtitle, actions, true, c)
}
