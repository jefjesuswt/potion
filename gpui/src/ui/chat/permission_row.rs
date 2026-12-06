//! Permission cards in the chat feed (moved out of `feed.rs` for SRP: file-size invariant).
use super::feed::ChatFeedHost;
use crate::i18n::{fill, tr};
use crate::protocol::models::{PermissionDecision, PermissionRequest};
use crate::protocol::persona::PersonaSummary;
use crate::theme::theme_colors;
use crate::ui::kit::{page_column, pill_button, PillVariant, READING_WIDTH};
use crate::ui::mascot::{animated_mascot_for, MascotState};
use crate::ui::request_card::RequestCard;
use crate::ui::sessions::loose::agent_name;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::Sizable;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, StatefulInteractiveElement, Styled,
};

pub fn render_permission<V: ChatFeedHost>(
    ix: usize,
    p: &PermissionRequest,
    persona: Option<&PersonaSummary>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let rid_allow = p.request_id.clone();
    let rid_rem = p.request_id.clone();
    let rid_deny = p.request_id.clone();
    let tool = p.display_name.as_deref().unwrap_or(&p.tool_name);
    let who = agent_name(persona, Some(&p.persona_id), tr("The agent"));
    let title = fill(tr("{} wants to use {}"), &[who, tool]);

    let mut body: Vec<gpui_kit::AnyElement> = Vec::new();
    if let Some(d) = &p.description {
        body.push(div().child(d.clone()).into_any_element());
    }
    body.push(
        div().w_full().px(px(12.0)).py(px(10.0)).rounded(px(10.0)).bg(c.bg).font_family(crate::theme::FONT_MONO).child(p.input_summary.clone()).into_any_element(),
    );
    if let Some(impact) = &p.impact {
        body.push(div().id(SharedString::from(format!("perm_impact_{}", p.request_id))).text_color(c.warn).font_weight(FontWeight::MEDIUM).child(impact.clone()).test_support().into_any_element());
    }
    if let Some(r) = &p.decision_reason {
        body.push(div().font_weight(FontWeight::MEDIUM).child(format!("{}: {r}", tr("Reason"))).into_any_element());
    }
    if let Some(path) = &p.blocked_path {
        body.push(div().child(format!("{}: {path}", tr("Path"))).into_any_element());
    }

    // The safe choice is the primary one: Deny when the hub recommends saying no.
    let (allow_v, deny_v) = if p.default_to_no { (PillVariant::Outline, PillVariant::Primary) } else { (PillVariant::Primary, PillVariant::Outline) };
    let allow = pill_button(("perm_allow", ix), tr("Allow"), allow_v).on_click(cx.listener(move |view, _, _, cx| {
        view.on_respond_permission(rid_allow.clone(), PermissionDecision::Allow, false, cx);
    }));
    let deny = pill_button(("perm_deny", ix), if p.default_to_no { tr("Deny (recommended)") } else { tr("Deny") }, deny_v).on_click(cx.listener(move |view, _, _, cx| {
        view.on_respond_permission(rid_deny.clone(), PermissionDecision::Deny, false, cx);
    }));
    let mut card = RequestCard::new(format!("permission_card_{}", p.request_id), title, true)
        .leading(animated_mascot_for(format!("perm_mascot:{}", p.request_id), persona, 36.0, dark, MascotState::WaitingPermission))
        .body(body)
        .action(allow);
    if p.can_remember {
        card = card.action(pill_button(("perm_remember", ix), tr("Always allow"), PillVariant::Outline).on_click(cx.listener(move |view, _, _, cx| {
            view.on_respond_permission(rid_rem.clone(), PermissionDecision::Allow, true, cx);
        })));
    }
    card.action(deny).render(c)
}

/// The centered reading column shared by transcript and permission cards.
pub fn column() -> gpui_kit::Div {
    page_column(READING_WIDTH).gap(px(12.0))
}
