//! Evidence tiles of the card detail (Compose `CardSections::EvidenceGrid`: kind icon, kind, file name).
use super::detail::CardDetailHost;
use crate::i18n::tr;
use crate::protocol::board::{Card, EvidenceKind};
use crate::state::board_state::{evidence_view_kind, file_name_of, EvidenceViewKind};
use crate::theme::theme_colors;
use crate::ui::icons::icon;
use crate::ui::kit::{self, empty_hint, section_label};
use gpui_kit::base::TestSupportExt;
use gpui_kit::{
    div, px, Context, InteractiveElement, IntoElement, ParentElement, StatefulInteractiveElement,
    Styled,
};

pub fn evidence_glyph(file_name: &str, kind: EvidenceKind) -> &'static str {
    match evidence_view_kind(file_name) {
        EvidenceViewKind::Image => "image",
        EvidenceViewKind::Video => "video",
        _ => match kind {
            EvidenceKind::Test => "check",
            _ => "file",
        },
    }
}

pub fn evidence_kind_label(kind: EvidenceKind) -> &'static str {
    match kind {
        EvidenceKind::Screenshot => "screenshot",
        EvidenceKind::Video => "video",
        EvidenceKind::Test => "test",
        EvidenceKind::Log => "log",
        EvidenceKind::Trace => "trace",
        EvidenceKind::Other => "other",
    }
}

pub fn render_evidence_section<V: CardDetailHost>(
    card: &Card,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(section_label(format!("{} ({})", tr("Evidence"), card.evidence.len()), true, c))
        .children(
            card.evidence
                .is_empty()
                .then(|| empty_hint(tr("No evidence. Verified needs some."), c)),
        )
        .child(
            div()
                .flex()
                .flex_wrap()
                .gap(px(8.0))
                .children(card.evidence.iter().enumerate().map(|(ix, ev)| {
                    let cid = card.id.clone();
                    let eid = ev.id.clone();
                    let name = file_name_of(&ev.path).to_string();
                    let glyph = evidence_glyph(&name, ev.kind);
                    let kind = evidence_kind_label(ev.kind);
                    let label = name.clone();
                    kit::card(c.surface2, 14.0, 12.0, false, c)
                        .id(("ev_item", ix))
                        .w(px(130.0))
                        .h(px(96.0))
                        .cursor_pointer()
                        .hover(move |s| s.bg(c.surface3))
                        .justify_between()
                        .on_click(cx.listener(move |v, _, _, cx| {
                            v.on_open_evidence(cid.clone(), eid.clone(), name.clone(), cx);
                        }))
                        .child(icon(glyph, 18.0, c.muted))
                        .child(
                            div()
                                .child(div().text_xs().text_color(c.muted).child(kind))
                                .child(div().truncate().text_sm().text_color(c.fg).child(label)),
                        )
                        .test_support()
                })),
        )
}
