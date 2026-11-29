//! Full-size Evidence Viewer (Compose `EvidenceViewer.kt` + `EvidenceContent.kt` + `TsvTable.kt`).
use super::detail::CardDetailHost;
use super::evidence_panel::render_side_panel;
use super::tile::status_style;
use crate::i18n::tr;
use crate::protocol::board::Card;
use crate::protocol::persona::PersonaSummary;
use crate::state::board_state::{project_name, BoardState, EvidencePreview, EvidenceViewKind};
use crate::theme::{theme_colors, PotionColors, FONT_MONO};
use crate::ui::icons::icon;
use crate::ui::kit::{self, icon_button, loading, pill, pill_button, IconFill, PillSize, PillVariant, Tone};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, img, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ObjectFit,
    ParentElement, StatefulInteractiveElement, Styled, StyledImage,
};
use std::sync::Arc;

pub fn render_evidence_viewer<V: CardDetailHost>(
    host: &V,
    card: &Card,
    board: &BoardState,
    personas: &[PersonaSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let selected_id = board.open_evidence_id.as_deref().unwrap_or("");
    let ev = card
        .evidence
        .iter()
        .find(|e| e.id == selected_id)
        .or_else(|| card.evidence.first());

    let short_id: String = card.id.chars().take(8).collect();
    let (status_lbl, _) = status_style(card.status);
    let mut meta = vec![short_id, status_lbl.to_string(), project_name(&card.project_dir).to_string()];
    if let Some(f) = &card.feature {
        meta.push(format!("feature {f}"));
    }

    let header = div()
        .px(px(20.0))
        .py(px(12.0))
        .bg(c.surface)
        .border_b_1()
        .border_color(c.border)
        .flex()
        .items_center()
        .gap(px(12.0))
        .child(
            icon_button("evidence_back", "back", 38.0, IconFill::Surface, false, c)
                .on_click(cx.listener(|v, _, _, cx| v.on_close_evidence(cx))),
        )
        .child(
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .child(div().text_base().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).truncate().child(card.title.clone()))
                .child(div().text_xs().text_color(c.muted).truncate().child(meta.join(" · "))),
        );

    let main_pane = render_main_content(ev, board, c, cx);
    let side_panel = render_side_panel(host, card, ev.map(|e| e.id.as_str()).unwrap_or(""), board, personas, c, cx);

    div()
        .id("evidence_viewer")
        .size_full()
        .bg(c.bg)
        .flex()
        .flex_col()
        .child(header)
        .child(
            div()
                .flex_1()
                .min_h_0()
                .flex()
                .flex_row()
                .child(main_pane)
                .child(side_panel),
        )
        .test_support()
}

fn render_main_content<V: CardDetailHost>(
    ev: Option<&crate::protocol::board::Evidence>,
    board: &BoardState,
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let inner: AnyElement = if ev.is_none() {
        div().text_sm().text_color(c.muted).child(tr("This card has no evidence.")).into_any_element()
    } else if board.evidence_loading {
        loading(Some(tr("Loading evidence…")), c).into_any_element()
    } else if let Some(err) = &board.evidence_error {
        div().p(px(16.0)).text_sm().text_color(c.err).child(err.clone()).into_any_element()
    } else if let Some(pv) = &board.evidence_preview {
        render_preview(pv, c, cx)
    } else {
        loading(Some(tr("Loading evidence…")), c).into_any_element()
    };

    div()
        .flex_1()
        .min_w_0()
        .h_full()
        .p(px(20.0))
        .flex()
        .flex_col()
        .child(
            kit::card(c.surface, 16.0, 16.0, true, c)
                .flex_1()
                .min_h_0()
                .w_full()
                .child(inner),
        )
}

fn render_preview<V: CardDetailHost>(pv: &EvidencePreview, c: PotionColors, cx: &mut Context<V>) -> AnyElement {
    if let Some(im) = &pv.image {
        return div()
            .flex_1()
            .min_h_0()
            .w_full()
            .flex()
            .items_center()
            .justify_center()
            .child(
                img(Arc::clone(im))
                    .id("evidence_image")
                    .w_full()
                    .h_full()
                    .object_fit(ObjectFit::Contain)
                    .test_support(),
            )
            .into_any_element();
    }
    if let Some(rows) = &pv.rows {
        return render_tsv_table(rows, c);
    }
    if let Some(text) = &pv.text {
        return div()
            .id("evidence_text_scroll")
            .flex_1()
            .min_h_0()
            .w_full()
            .overflow_y_scroll()
            .flex()
            .flex_col()
            .p(px(8.0))
            .rounded(px(10.0))
            .bg(c.bg)
            .child(Label::new(text.clone()).font_family(FONT_MONO).text_xs().text_color(c.fg))
            .test_support()
            .into_any_element();
    }
    let btn_label = if pv.kind == EvidenceViewKind::Video { tr("Play video") } else { tr("Open file") };
    let glyph = if pv.kind == EvidenceViewKind::Video { "video" } else { "file" };
    let url = pv.signed_url.clone();
    div()
        .flex_1()
        .w_full()
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(12.0))
        .child(icon(glyph, 40.0, c.muted))
        .child(div().font_family(FONT_MONO).text_sm().text_color(c.fg).child(pv.name.clone()))
        .children(url.map(|u| {
            pill_button("evidence_open_external", btn_label, PillVariant::Primary)
                .on_click(cx.listener(move |v, _, _, cx| v.on_open_evidence_external(u.clone(), cx)))
        }))
        .child(
            div()
                .text_xs()
                .text_color(c.muted)
                .child(tr("Opens in your system's player. The link is valid for 15 minutes.")),
        )
        .into_any_element()
}

fn render_tsv_table(rows: &[Vec<String>], c: PotionColors) -> AnyElement {
    if rows.is_empty() {
        return div().text_sm().text_color(c.muted).child(tr("Empty file.")).into_any_element();
    }
    let header = &rows[0];
    div()
        .id("evidence_table_scroll")
        .flex_1()
        .min_h_0()
        .w_full()
        .overflow_y_scroll()
        .flex()
        .flex_col()
        .rounded(px(12.0))
        .border_1()
        .border_color(c.border)
        .child(tsv_row(header, true, c))
        .children(rows.iter().skip(1).map(|r| {
            div().border_t_1().border_color(c.border).child(tsv_row(r, false, c))
        }))
        .test_support()
        .into_any_element()
}

fn tsv_row(cells: &[String], header: bool, c: PotionColors) -> impl IntoElement {
    div()
        .w_full()
        .bg(if header { c.surface2 } else { c.surface })
        .flex()
        .flex_row()
        .children(cells.iter().enumerate().map(|(i, cell)| {
            let trimmed = cell.trim();
            let content: AnyElement = if !header && matches!(trimmed, "PASS" | "FAIL" | "BLOCKED") {
                let tone = match trimmed {
                    "PASS" => Tone::Ok,
                    "FAIL" => Tone::Err,
                    _ => Tone::Warn,
                };
                pill(trimmed.to_string(), tone, PillSize::Small, c).into_any_element()
            } else if header {
                div().text_xs().font_weight(FontWeight::MEDIUM).text_color(c.muted).child(cell.clone()).into_any_element()
            } else if i == 0 {
                div().font_family(FONT_MONO).text_xs().text_color(c.fg).child(cell.clone()).into_any_element()
            } else {
                div().text_xs().text_color(c.fg).child(cell.clone()).into_any_element()
            };
            div().flex_1().min_w(px(80.0)).px(px(10.0)).py(px(8.0)).child(content)
        }))
}
