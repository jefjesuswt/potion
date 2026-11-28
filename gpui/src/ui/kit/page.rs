//! Screen structure: page shell, header, scroll, centred column, sections and setting rows
//! (Compose `Page`, `ScreenHeader`, `PageSection`, `SettingRow`, `SectionLabel`, `ReadingWidth`).
use crate::i18n::tr;
use crate::theme::PotionColors;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, AnyElement, Div, ElementId, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, Stateful, StatefulInteractiveElement, Styled};

/// Width of the chat transcript, the composer and the cards that sit in it (Compose `ReadingWidth`).
pub const READING_WIDTH: f32 = 860.0;
/// Width of form-like pages: settings, permissions, a debate.
pub const FORM_WIDTH: f32 = 760.0;

/// A screen: full size, page background, header and body stacked.
pub fn page(c: PotionColors) -> Div {
    div().size_full().flex().flex_col().bg(c.bg).text_color(c.fg)
}

/// The scrolling body under a page header. It is a column, so its content can grow past it and scroll.
pub fn page_scroll(id: impl Into<ElementId>) -> Stateful<Div> {
    div().id(id).flex_1().min_h_0().overflow_y_scroll().flex().flex_col()
}

/// A column at most `max_w` wide; inside a `page_scroll().items_center()` it sits centred.
pub fn page_column(max_w: f32) -> Div {
    div().w_full().max_w(px(max_w)).flex().flex_col()
}

/// A page header kept over a centred `page_column(max_w)`, so the title lines up with the content
/// instead of staying at the far left while the column sits in the middle.
pub fn centered_header(header: Div, max_w: f32) -> Div {
    div().flex_none().w_full().flex().justify_center().child(header.w_full().max_w(px(max_w)))
}

/// Page title row: large title, optional subtitle; callers chain the actions.
pub fn page_header(title: impl Into<SharedString>, subtitle: Option<&'static str>, c: PotionColors) -> Div {
    div()
        .flex_none()
        .flex()
        .items_center()
        .gap(px(8.0))
        .px(px(24.0))
        .py(px(12.0))
        .min_h(px(68.0))
        .child(
            div()
                .flex_1()
                .min_w_0()
                .child(div().text_2xl().font_weight(FontWeight::BOLD).text_color(c.fg).child(title.into()))
                .children(subtitle.map(|s| div().text_sm().text_color(c.muted).child(s))),
        )
}

/// Small muted label over a group; `uppercase` for section titles, plain for list groups.
pub fn section_label(text: impl Into<SharedString>, uppercase: bool, c: PotionColors) -> Div {
    let text: SharedString = text.into();
    let text = if uppercase { SharedString::from(text.to_uppercase()) } else { text };
    div().child(Label::new(text).text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted))
}

/// Rounded `surface2` block with a section label on top (radius 16, padding 18).
pub fn section(title: impl Into<SharedString>, c: PotionColors) -> Div {
    div().flex().flex_col().gap(px(10.0)).p(px(18.0)).rounded(px(16.0)).bg(c.surface2).child(section_label(title, true, c))
}

/// Compose `PageSection`: section label, optional description, rows in a rounded `surface` card.
pub fn page_section(title: &'static str, description: Option<&'static str>, rows: Vec<AnyElement>, c: PotionColors) -> Div {
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(section_label(tr(title), true, c).pl(px(4.0)))
        .children(description.map(|d| div().px(px(4.0)).text_xs().text_color(c.muted).child(tr(d))))
        .child(div().w_full().rounded(px(20.0)).bg(c.surface).px(px(16.0)).py(px(2.0)).flex().flex_col().children(rows))
}

/// Compose `SettingRow`: label and detail on the left, value or control on the right.
pub fn setting_row(label: impl Into<SharedString>, detail: Option<SharedString>, trailing: Option<AnyElement>, c: PotionColors) -> AnyElement {
    div()
        .w_full()
        .py(px(14.0))
        .flex()
        .items_center()
        .gap(px(16.0))
        .child(
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap(px(2.0))
                .child(Label::new(label.into()).text_sm().font_weight(FontWeight::MEDIUM))
                .children(detail.map(|d| div().text_xs().text_color(c.muted).child(d))),
        )
        .children(trailing)
        .into_any_element()
}
