//! Settings → Hub → «Version» (docs/features/actualizar.md): what the hub runs, whether `main` is ahead,
//! and the «Update» button. The texts are pure functions, tested on their own.
use crate::i18n::{fill, tr};
use crate::protocol::deploy::{DeployInfo, DeployState};
use crate::theme::{theme_colors, PotionColors};
use crate::ui::kit::{page_section, pill_button, PillVariant};
use crate::ui::settings::SettingsPage;
use crate::ui::settings_services::{service_row, LocalServicesHost};
use gpui_kit::base::{Disableable, TestSupportExt};
use gpui_kit::component::label::Label;
use gpui_kit::{div, AnyElement, Context, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

/// What the row offers: nothing, «Check» or «Update» (disabled while an update runs).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UpdateAction {
    None,
    Check,
    Update { enabled: bool },
}

/// "0.2.0 · 77edd7f".
pub fn version_label(info: &DeployInfo) -> String {
    format!("{} · {}", info.version, info.commit)
}

/// The detail line (contract states 1–7) and whether it is an error.
pub fn update_detail(info: &DeployInfo) -> (String, bool) {
    if let Some(run) = info.status.as_ref() {
        match run.state {
            DeployState::Running => return (fill(tr("Updating… · {}"), &[run.step.as_deref().unwrap_or("…")]), false),
            DeployState::Failed => {
                let step = run.step.as_deref().unwrap_or("?");
                return (fill(tr("Update failed at {}: {}"), &[step, run.error.as_deref().unwrap_or("")]), true);
            }
            // A finished update says so until main moves on again.
            DeployState::Done if run.commit.as_deref() == Some(info.commit.as_str()) && info.behind.unwrap_or(0) == 0 => {
                let mut text = fill(tr("Updated to {}"), &[&info.commit]);
                for n in run.nodes.iter().flatten() {
                    text.push_str(&format!(" · {}: {}", n.name, n.result));
                }
                return (text, false);
            }
            DeployState::Done => {}
        }
    }
    if !info.available {
        return (tr("Updates run on the main hub's machine (needs ~/.potion/deploy/repo)").to_string(), false);
    }
    match (info.behind, info.latest.as_deref()) {
        (Some(0), _) => (tr("Up to date").to_string(), false),
        (Some(1), Some(latest)) => (fill(tr("1 new change on main ({})"), &[latest]), false),
        (Some(n), Some(latest)) => (fill(tr("{} new changes on main ({})"), &[&n.to_string(), latest]), false),
        _ => (tr("Not checked yet").to_string(), false),
    }
}

pub fn update_action(info: &DeployInfo) -> UpdateAction {
    if !info.available {
        UpdateAction::None
    } else if info.running() {
        UpdateAction::Update { enabled: false }
    } else if info.behind.unwrap_or(0) > 0 {
        UpdateAction::Update { enabled: true }
    } else {
        UpdateAction::Check
    }
}

pub fn update_section<V: LocalServicesHost>(state: &SettingsPage, cx: &mut Context<V>) -> AnyElement {
    let c = theme_colors(state.dark_mode);
    let Some(info) = state.services.deploy.as_ref() else {
        return page_section("Potion", None, vec![row_shell(tr("Checking…").to_string(), false, None, c)], c).into_any_element();
    };
    let (detail, is_error) = update_detail(info);
    let button: Option<AnyElement> = match update_action(info) {
        UpdateAction::None => None,
        UpdateAction::Check => Some(
            pill_button("update_check", tr("Check"), PillVariant::Ghost)
                .on_click(cx.listener(|v, _, _, cx| v.on_check_update(cx)))
                .into_any_element(),
        ),
        UpdateAction::Update { enabled } => Some(
            pill_button("update_start", tr("Update"), PillVariant::Primary)
                .disabled(!enabled)
                .on_click(cx.listener(|v, _, _, cx| v.on_start_update(cx)))
                .into_any_element(),
        ),
    };
    let row = div()
        .id("settings_version")
        .child(service_row(
            tr("Version"),
            Some(Label::new(SharedString::from(version_label(info))).text_color(c.muted).into_any_element()),
            Some(detail_label(detail, is_error, c)),
            button.into_iter().collect(),
            false,
            c,
        ))
        .test_support();
    page_section("Potion", None, vec![row.into_any_element()], c).into_any_element()
}

fn row_shell(detail: String, is_error: bool, button: Option<AnyElement>, c: PotionColors) -> AnyElement {
    service_row(tr("Version"), None, Some(detail_label(detail, is_error, c)), button.into_iter().collect(), false, c).into_any_element()
}

fn detail_label(text: String, is_error: bool, c: PotionColors) -> AnyElement {
    let label = Label::new(SharedString::from(text)).text_color(if is_error { c.err } else { c.muted });
    if is_error { div().id("update_error").child(label).test_support().into_any_element() } else { label.into_any_element() }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::deploy::DeployInfo;

    fn info(raw: serde_json::Value) -> DeployInfo {
        let mut v = serde_json::json!({ "commit": "77edd7f", "version": "0.2.0", "available": true, "behind": 3, "latest": "a1b2c3d", "status": null });
        for (k, val) in raw.as_object().unwrap() {
            v[k] = val.clone();
        }
        serde_json::from_value(v).unwrap()
    }

    #[test]
    fn the_row_follows_the_contract_states() {
        let detail = |raw| update_detail(&info(raw)).0;
        assert_eq!(detail(serde_json::json!({ "behind": 0 })), "Up to date");
        assert_eq!(detail(serde_json::json!({})), "3 new changes on main (a1b2c3d)");
        assert_eq!(detail(serde_json::json!({ "behind": 1 })), "1 new change on main (a1b2c3d)");
        assert_eq!(detail(serde_json::json!({ "behind": null, "latest": null })), "Not checked yet");
        assert!(detail(serde_json::json!({ "available": false })).starts_with("Updates run on the main hub"));
        let running = serde_json::json!({ "status": { "state": "running", "step": "gates", "startedAt": 1 } });
        assert_eq!(detail(running.clone()), "Updating… · gates");
        assert_eq!(update_action(&info(running)), UpdateAction::Update { enabled: false });
        let done = serde_json::json!({ "behind": 0, "status": { "state": "done", "commit": "77edd7f", "startedAt": 1, "nodes": [{ "name": "laptop", "result": "updated" }] } });
        assert_eq!(detail(done), "Updated to 77edd7f · laptop: updated");
        let failed = info(serde_json::json!({ "status": { "state": "failed", "step": "gates", "error": "boom", "startedAt": 1 } }));
        assert_eq!(update_detail(&failed), ("Update failed at gates: boom".to_string(), true));
        assert_eq!(update_action(&info(serde_json::json!({ "available": false }))), UpdateAction::None);
        assert_eq!(update_action(&info(serde_json::json!({ "behind": 0 }))), UpdateAction::Check);
        assert_eq!(version_label(&info(serde_json::json!({}))), "0.2.0 · 77edd7f");
    }
}
