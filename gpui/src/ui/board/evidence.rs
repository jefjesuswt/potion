//! Evidence tiles of the card detail (Compose `EvidenceContent`: kind icon, kind, file name).
use super::detail::CardDetailHost;
use crate::protocol::board::{Card, EvidenceKind};
use crate::state::board_state::BoardState;
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use gpui_kit::{
    div, img, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};
use std::sync::Arc;

pub fn render_evidence_section<V: CardDetailHost>(
    card: &Card,
    board: &BoardState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(format!("EVIDENCE ({})", card.evidence.len())))
        .child(div().flex().flex_wrap().gap(px(8.0)).children(card.evidence.iter().enumerate().map(|(ix, ev)| {
            let cid = card.id.clone();
            let eid = ev.id.clone();
            let name = ev.path.rsplit(['/', '\\']).next().unwrap_or(&ev.path).to_string();
            let (glyph, kind) = match ev.kind {
                EvidenceKind::Screenshot => ("image", "screenshot"),
                EvidenceKind::Video => ("video", "video"),
                EvidenceKind::Test => ("check", "test"),
                EvidenceKind::Log => ("file", "log"),
                EvidenceKind::Trace => ("file", "trace"),
                EvidenceKind::Other => ("file", "other"),
            };
            let label = name.clone();
            div()
                .id(("ev_item", ix))
                .w(px(130.0))
                .h(px(96.0))
                .p(px(12.0))
                .rounded(px(14.0))
                .bg(c.surface2)
                .cursor_pointer()
                .hover(move |s| s.bg(c.surface3))
                .flex()
                .flex_col()
                .justify_between()
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_evidence(cid.clone(), eid.clone(), name.clone(), cx)))
                .child(icon(glyph, 18.0, c.muted))
                .child(
                    div()
                        .child(div().text_xs().text_color(c.muted).child(kind))
                        .child(div().truncate().text_sm().text_color(c.fg).child(label)),
                )
        })))
        .children(board.evidence_error.as_ref().map(|e| div().text_xs().text_color(c.err).child(e.clone())))
        .children(board.evidence_preview.as_ref().map(|pv| {
            let mut preview_box = div().p(px(12.0)).rounded(px(14.0)).bg(c.surface2).flex().flex_col().gap(px(6.0))
                .child(div().text_xs().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(pv.name.clone()));
            if let Some(im) = &pv.image {
                preview_box = preview_box.child(img(Arc::clone(im)).max_w(px(400.0)).max_h(px(260.0)).rounded(px(10.0)));
            } else if let Some(txt) = &pv.text {
                preview_box = preview_box.child(div().max_h(px(200.0)).font_family(crate::theme::FONT_MONO).text_xs().text_color(c.muted).child(txt.clone()));
            }
            preview_box
        }))
}

