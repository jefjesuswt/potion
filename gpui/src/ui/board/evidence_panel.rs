//! Right side panel of the Evidence Viewer: latest verdict, re-verify, Your verdict and Files list.
use super::detail::CardDetailHost;
use super::evidence::{evidence_glyph, evidence_kind_label};
use crate::i18n::{fill, tr};
use crate::protocol::board::{Card, CardStatus, VerdictValue};
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::{
    actor_name, file_name_of, reverify_target, takes_verdict, BoardState,
};
use crate::theme::{PotionColors, FONT_MONO};
use crate::ui::kit::{
    self, icon_tile, list_row, pill, pill_button, row_text, section_label, Density, PillSize,
    PillVariant, Tone,
};
use gpui_kit::component::input::Input;
use gpui_kit::{
    div, px, Context, InteractiveElement, IntoElement, ParentElement, StatefulInteractiveElement,
    Styled,
};

pub fn render_side_panel<V: CardDetailHost>(
    host: &V,
    card: &Card,
    selected_id: &str,
    board: &BoardState,
    personas: &[PersonaSummary],
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let last_verdict = card.verdicts.last().map(|v| {
        let (bg, tone) = match v.verdict {
            VerdictValue::PASS => (c.ok_bg, Tone::Ok),
            VerdictValue::FAIL => (c.err_bg, Tone::Err),
            VerdictValue::BLOCKED => (c.warn_bg, Tone::Warn),
        };
        let who = actor_name(&v.by, personas).to_string();
        div()
            .flex()
            .flex_col()
            .gap(px(6.0))
            .child(section_label(tr("Verdict"), true, c))
            .child(
                kit::card(bg, 14.0, 14.0, false, c)
                    .gap(px(6.0))
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(8.0))
                            .child(pill(format!("{:?}", v.verdict), tone, PillSize::Small, c))
                            .child(div().text_xs().text_color(c.muted).child(who)),
                    )
                    .child(div().text_sm().text_color(c.fg).child(v.reason.clone())),
            )
    });

    let reverify_btn = reverify_target(card).map(|(sid, pid)| {
        let name = personas
            .iter()
            .find(|p| p.id == pid)
            .map(|p| p.name.as_str())
            .unwrap_or(pid)
            .to_string();
        let cid = card.id.clone();
        let sid_owned = sid.to_string();
        let who = name.clone();
        pill_button(
            "evidence_reverify",
            fill(tr("Ask {} to verify again"), &[&name]),
            PillVariant::Primary,
        )
        .on_click(cx.listener(move |v, _, window, cx| {
            v.on_reverify_card(cid.clone(), sid_owned.clone(), who.clone(), window, cx);
        }))
    });

    let verdict_form = takes_verdict(card.status).then(|| {
        let cid = card.id.clone();
        let eid = selected_id.to_string();
        let pending = board.pending_verdict;
        div()
            .flex()
            .flex_col()
            .gap(px(8.0))
            .child(section_label(tr("Your verdict"), true, c))
            .child(div().text_xs().text_color(c.muted).child(tr("Based on the file you are looking at.")))
            .child(
                div()
                    .flex()
                    .gap(px(8.0))
                    .children([VerdictValue::PASS, VerdictValue::FAIL, VerdictValue::BLOCKED].into_iter().enumerate().map(|(ix, v)| {
                        let variant = if pending == Some(v) { PillVariant::Primary } else { PillVariant::Outline };
                        pill_button(("verdict_pick", ix), format!("{v:?}"), variant)
                            .on_click(cx.listener(move |h, _, _, cx| h.on_pick_verdict(Some(v), cx)))
                    })),
            )
            .children(pending.map(|verdict| {
                let cid_s = cid.clone();
                let eid_s = eid.clone();
                kit::card(c.surface2, 12.0, 10.0, true, c)
                    .gap(px(8.0))
                    .child(Input::new(&host.board_inputs().verdict_reason))
                    .child(
                        div()
                            .flex()
                            .gap(px(8.0))
                            .child(
                                pill_button("verdict_submit_btn", fill(tr("Submit {}"), &[&format!("{verdict:?}")]), PillVariant::Primary)
                                    .on_click(cx.listener(move |h, _, window, cx| {
                                        h.on_submit_verdict(cid_s.clone(), verdict, eid_s.clone(), window, cx);
                                    })),
                            )
                            .child(
                                pill_button("verdict_cancel_btn", tr("Cancel"), PillVariant::Ghost)
                                    .on_click(cx.listener(|h, _, _, cx| h.on_pick_verdict(None, cx))),
                            ),
                    )
            }))
    });

    let hint = next_step_hint(card).map(|txt| {
        div()
            .flex()
            .flex_col()
            .gap(px(6.0))
            .child(section_label(tr("What it takes to move on"), true, c))
            .child(div().text_sm().text_color(c.muted).child(txt))
    });

    let files = div()
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(section_label(format!("{} · {}", tr("Files"), card.evidence.len()), true, c))
        .children(card.evidence.iter().enumerate().map(|(ix, ev)| {
            let cid = card.id.clone();
            let eid = ev.id.clone();
            let name = file_name_of(&ev.path).to_string();
            let glyph = evidence_glyph(&name, ev.kind);
            let sub = format!("{} · {}", evidence_kind_label(ev.kind), actor_name(&ev.added_by, personas));
            let label = name.clone();
            list_row(("ev_file_row", ix), Density::Normal, ev.id == selected_id, true, c)
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_evidence(cid.clone(), eid.clone(), name.clone(), cx)))
                .child(icon_tile(glyph, c.surface, c))
                .child(row_text(
                    div().font_family(FONT_MONO).text_xs().text_color(c.fg).truncate().child(label),
                    Some(div().text_xs().text_color(c.muted).truncate().child(sub).into_any_element()),
                ))
        }));

    div()
        .id("evidence_side_scroll")
        .w(px(360.0))
        .h_full()
        .flex_none()
        .bg(c.surface)
        .border_l_1()
        .border_color(c.border)
        .overflow_y_scroll()
        .p(px(20.0))
        .flex()
        .flex_col()
        .gap(px(18.0))
        .children(last_verdict)
        .children(reverify_btn)
        .children(verdict_form)
        .children(hint)
        .child(files)
}

fn next_step_hint(card: &Card) -> Option<String> {
    match card.status {
        CardStatus::InProgress | CardStatus::Review => Some(
            tr("A PASS from a session other than the author, with at least one piece of evidence.")
                .to_string(),
        ),
        CardStatus::Verified => Some(tr("Your confirmation to move it to Done.").to_string()),
        CardStatus::Blocked => card.blocked_reason.as_ref().map(|r| format!("{}: {r}", tr("Unblock it"))),
        _ => None,
    }
}
