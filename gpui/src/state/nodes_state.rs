//! Machines (nodes) of the hub as the screens see them: names, online state and texts (ADR 0046).
use crate::i18n::{fill, tr};
use crate::protocol::nodes::{NodePairInfo, NodeSummary};

/// The hub's own machine: clients don't know its host name.
pub const MAIN_MACHINE: &str = "This machine";

/// A machine where sessions can run: the hub's (`node_id` = None) or a paired node.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Machine {
    pub node_id: Option<String>,
    pub name: String,
    pub online: bool,
}

/// The hub's machine first, then the nodes. Without nodes there is one machine and the app doesn't name it.
pub fn machines(nodes: &[NodeSummary]) -> Vec<Machine> {
    std::iter::once(Machine { node_id: None, name: tr(MAIN_MACHINE).to_string(), online: true })
        .chain(nodes.iter().map(|n| Machine { node_id: Some(n.id.clone()), name: n.name.clone(), online: n.online }))
        .collect()
}

pub fn machine_of(node_id: Option<&str>, nodes: &[NodeSummary]) -> Machine {
    match node_id {
        None => Machine { node_id: None, name: tr(MAIN_MACHINE).to_string(), online: true },
        Some(id) => nodes
            .iter()
            .find(|n| n.id == id)
            .map(|n| Machine { node_id: Some(n.id.clone()), name: n.name.clone(), online: n.online })
            .unwrap_or_else(|| Machine { node_id: Some(id.to_string()), name: tr("Removed machine").to_string(), online: false }),
    }
}

/// «laptop» or «laptop · offline» (state 7); `None` with a single machine.
pub fn machine_label(node_id: Option<&str>, nodes: &[NodeSummary]) -> Option<String> {
    if nodes.is_empty() {
        return None;
    }
    let m = machine_of(node_id, nodes);
    Some(if m.online { m.name } else { fill(tr("{} · offline"), &[&m.name]) })
}

/// The composer note while the session's machine is off (state 7).
pub fn offline_composer_text(name: &str) -> String {
    fill(tr("{} is offline. The conversation continues when it reconnects."), &[name])
}

/// «Online» or «Offline · seen 5 min ago» (state 8).
pub fn node_status_text(node: &NodeSummary, now: i64) -> String {
    if node.online {
        return tr("Online").to_string();
    }
    let Some(seen) = node.last_seen_at else {
        return tr("Offline · never connected").to_string();
    };
    let min = ((now - seen) / 60_000).max(0);
    let ago = if min < 1 {
        tr("just now").to_string()
    } else if min < 60 {
        fill(tr("{} min ago"), &[&min.to_string()])
    } else if min < 48 * 60 {
        fill(tr("{} h ago"), &[&(min / 60).to_string()])
    } else {
        fill(tr("{} days ago"), &[&(min / (24 * 60)).to_string()])
    };
    fill(tr("Offline · seen {}"), &[&ago])
}

/// Row detail: status, runtimes and Potion version.
pub fn node_detail(node: &NodeSummary, now: i64) -> String {
    let mut parts = vec![node_status_text(node, now)];
    if node.runtimes.is_empty() {
        parts.push(tr("No runtimes").to_string());
    }
    parts.extend(node.runtimes.iter().map(|r| {
        crate::protocol::loose::LooseRuntime::from_runtime_str(r).map(|rt| rt.display_name().to_string()).unwrap_or_else(|| r.clone())
    }));
    if let Some(v) = &node.version {
        parts.push(format!("v{v}"));
    }
    parts.join(" · ")
}

/// The command to run on the other computer to pair it with this hub.
pub fn node_pair_command(hub_url: Option<&str>, pin: &str) -> String {
    format!("potion-hub node pair {} {pin}", hub_url.unwrap_or("ws://<this hub>:7317/ws"))
}

/// «Pair a machine» in Settings → Hub: the PIN just created, or the error.
#[derive(Debug, Clone, Default)]
pub struct NodePairState {
    pub info: Option<NodePairInfo>,
    pub error: Option<String>,
}
