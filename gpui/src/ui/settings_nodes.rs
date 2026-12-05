//! Settings → Hub → «Machines» (state 8 of `docs/features/sesiones.md`): the paired nodes, their state,
//! «Pair a machine» with its PIN and command, and «Remove».
use crate::client::ConnectionState;
use crate::i18n::{fill, tr};
use crate::state::nodes_state::{node_detail, node_pair_command};
use crate::theme::theme_colors;
use crate::ui::kit::{empty_hint, page_section, pill, pill_button, PillSize, PillVariant, Tone};
use crate::ui::settings::SettingsPage;
use crate::ui::settings_services::service_row;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::{Disableable, Sizable};
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, Context, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

pub trait NodesHost: Sized + 'static {
    fn on_pair_node(&mut self, cx: &mut Context<Self>);
    fn on_remove_node(&mut self, node_id: String, cx: &mut Context<Self>);
}

pub fn nodes_section<V: NodesHost>(state: &SettingsPage, now: i64, cx: &mut Context<V>) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let connected = matches!(state.connection, ConnectionState::Connected { .. });
    let mut rows = Vec::new();
    if state.nodes.is_empty() {
        rows.push(div().py(px(12.0)).child(empty_hint(tr("No machines paired yet."), c).id("nodes_empty")).into_any_element());
    }
    for (i, node) in state.nodes.iter().enumerate() {
        let id = node.id.clone();
        let status = if node.online { pill(tr("Online"), Tone::Ok, PillSize::Small, c) } else { pill(tr("Offline"), Tone::Neutral, PillSize::Small, c) };
        let remove = pill_button(SharedString::from(format!("node_remove_{}", node.id)), tr("Remove"), PillVariant::Outline)
            .small()
            .disabled(!connected)
            .on_click(cx.listener(move |v, _, _, cx| v.on_remove_node(id.clone(), cx)));
        rows.push(
            div()
                .id(SharedString::from(format!("node_row_{}", node.id)))
                .child(service_row(
                    node.name.clone(),
                    Some(status.into_any_element()),
                    Some(Label::new(node_detail(node, now)).text_color(c.muted).into_any_element()),
                    vec![remove.into_any_element()],
                    i > 0,
                    c,
                ))
                .test_support()
                .into_any_element(),
        );
    }
    let pair = pill_button("node_pair", tr("Pair a machine"), PillVariant::Primary)
        .small()
        .disabled(!connected)
        .on_click(cx.listener(|v, _, _, cx| v.on_pair_node(cx)));
    rows.push(
        service_row(
            tr("Pair a machine"),
            None,
            Some(Label::new(tr("Shows a PIN to use on the other computer")).text_color(c.muted).into_any_element()),
            vec![pair.into_any_element()],
            true,
            c,
        )
        .into_any_element(),
    );
    if let Some(info) = &state.node_pair.info {
        let hub_url = state.pairing.info.as_ref().map(|p| p.ws_url.as_str()).or(state.services.endpoint_url.as_deref());
        let mins = ((info.expires_at - now) / 60_000).max(0).to_string();
        rows.push(
            div()
                .pb(px(12.0))
                .flex()
                .flex_col()
                .gap(px(4.0))
                .child(Label::new(fill(tr("PIN {}"), &[&info.pin])).id("node_pair_pin"))
                .child(Label::new(tr("On the other computer, run:")).text_color(c.muted))
                .child(Label::new(node_pair_command(hub_url, &info.pin)).id("node_pair_command"))
                .child(Label::new(fill(tr("Expires in {} min"), &[&mins])).text_color(c.muted))
                .into_any_element(),
        );
    }
    if let Some(err) = &state.node_pair.error {
        rows.push(div().pb(px(10.0)).child(Label::new(err.clone()).id("nodes_error").text_color(c.err)).into_any_element());
    }
    div()
        .id("nodes_section")
        .child(page_section(
            "Machines",
            Some("Other computers this hub can run sessions on. Each agent works where its code is."),
            rows,
            c,
        ))
        .test_support()
}
