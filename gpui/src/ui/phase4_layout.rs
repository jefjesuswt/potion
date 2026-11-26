use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use crate::i18n::tr;
use gpui_kit::{div, px, AnyElement, Div, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

/// Rounded block with a small uppercase label (Compose sections: radius 16, padding 18).
pub fn section(title: impl Into<SharedString>, dark: bool) -> gpui_kit::Div {
    let c = theme_colors(dark);
    let title: SharedString = title.into();
    div()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .p(px(18.0))
        .rounded(px(16.0))
        .bg(c.surface2)
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child(title.to_uppercase()))
}

/// Page title row (Compose `Page`): large title, optional subtitle; callers chain the actions.
pub fn page_header(title: &'static str, subtitle: Option<&'static str>, dark: bool) -> gpui_kit::Div {
    let c = theme_colors(dark);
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
                .child(div().text_2xl().font_weight(FontWeight::BOLD).text_color(c.fg).child(title))
                .children(subtitle.map(|s| div().text_sm().text_color(c.muted).child(s))),
        )
}

/// Compose `PageSection`: uppercase label, optional description, rows in a rounded `surface` card.
pub fn page_section(title: &'static str, description: Option<&'static str>, rows: Vec<AnyElement>, dark: bool) -> Div {
    let c = theme_colors(dark);
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(div().pl(px(4.0)).child(Label::new(SharedString::from(tr(title).to_uppercase())).text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted)))
        .children(description.map(|d| div().px(px(4.0)).text_xs().text_color(c.muted).child(tr(d))))
        .child(div().w_full().rounded(px(20.0)).bg(c.surface).px(px(16.0)).py(px(2.0)).flex().flex_col().children(rows))
}

/// Compose `SettingRow`: label and detail on the left, value or control on the right.
pub fn setting_row(label: impl Into<SharedString>, detail: Option<SharedString>, trailing: Option<AnyElement>, dark: bool) -> AnyElement {
    let c = theme_colors(dark);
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

/// "Soon" tag for settings that are not editable yet.
pub fn soon_tag(dark: bool) -> AnyElement {
    let c = theme_colors(dark);
    div().px(px(8.0)).py(px(2.0)).rounded_full().bg(c.info_bg).child(Label::new(tr("Soon")).text_size(px(11.0)).font_weight(FontWeight::SEMIBOLD).text_color(c.info)).into_any_element()
}

/// Pill button (Compose `PrimaryPill` / `SecondaryPill`).
pub fn pill_button(id: &'static str, label: &'static str, primary: bool, _dark: bool) -> Button {
    let b = Button::new(id).label(label).rounded(px(999.0)).px(px(16.0));
    if primary { b.primary() } else { b.ghost() }
}

pub fn field(label: &'static str, control: impl IntoElement) -> impl IntoElement {
    div()
        .flex_1()
        .flex()
        .flex_col()
        .gap(px(3.0))
        .child(Label::new(label).text_xs())
        .child(control)
}

/// Centered placeholder for a screen with nothing to list yet: what it is for and how to start.
pub fn empty_state(
    id: &'static str,
    title: &'static str,
    body: &'static str,
    dark: bool,
) -> impl IntoElement {
    div()
        .id(id)
        .size_full()
        .min_h(px(240.0))
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(6.0))
        .child(Label::new(title).font_weight(FontWeight::SEMIBOLD))
        .child(
            div()
                .max_w(px(440.0))
                .text_center()
                .text_sm()
                .text_color(theme_colors(dark).muted)
                .child(body),
        )
}
