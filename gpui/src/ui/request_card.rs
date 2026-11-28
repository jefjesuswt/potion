//! Something the agent asks of you in the chat — a permission, questions, a plan to review — drawn with one
//! skeleton (Compose `RequestCard`): leading mascot or icon, title and subtitle, state pill, body, and the
//! buttons on the right. While it waits for you the border is the warning colour.
use crate::theme::PotionColors;
use gpui_kit::component::label::Label;
use gpui_kit::{div, px, AnyElement, FontWeight, Hsla, InteractiveElement, IntoElement, ParentElement, SharedString, Styled};

pub struct RequestCard {
    id: SharedString,
    title: SharedString,
    waiting: bool,
    title_color: Option<Hsla>,
    leading: Option<AnyElement>,
    subtitle: Vec<AnyElement>,
    status: Option<AnyElement>,
    body: Vec<AnyElement>,
    actions: Vec<AnyElement>,
}

impl RequestCard {
    pub fn new(id: impl Into<SharedString>, title: impl Into<SharedString>, waiting: bool) -> Self {
        Self { id: id.into(), title: title.into(), waiting, title_color: None, leading: None, subtitle: vec![], status: None, body: vec![], actions: vec![] }
    }
    pub fn title_color(mut self, c: Hsla) -> Self {
        self.title_color = Some(c);
        self
    }
    pub fn leading(mut self, e: impl IntoElement) -> Self {
        self.leading = Some(e.into_any_element());
        self
    }
    pub fn subtitle(mut self, e: impl IntoElement) -> Self {
        self.subtitle.push(e.into_any_element());
        self
    }
    pub fn status(mut self, e: impl IntoElement) -> Self {
        self.status = Some(e.into_any_element());
        self
    }
    pub fn body(mut self, items: impl IntoIterator<Item = AnyElement>) -> Self {
        self.body.extend(items);
        self
    }
    pub fn action(mut self, e: impl IntoElement) -> Self {
        self.actions.push(e.into_any_element());
        self
    }

    pub fn render(self, c: PotionColors) -> AnyElement {
        let title = Label::new(self.title).text_sm().font_weight(FontWeight::SEMIBOLD).text_color(self.title_color.unwrap_or(c.fg));
        let header = div()
            .flex()
            .items_center()
            .gap(px(12.0))
            .children(self.leading)
            .child(div().flex_1().min_w_0().flex().flex_col().gap(px(2.0)).child(title).children(self.subtitle))
            .children(self.status);
        let actions = (!self.actions.is_empty()).then(|| div().pt(px(4.0)).flex().justify_end().items_center().gap(px(8.0)).children(self.actions));
        div()
            .id(self.id)
            .w_full()
            .flex()
            .flex_col()
            .gap(px(10.0))
            .p(px(16.0))
            .rounded(px(20.0))
            .bg(c.surface)
            .border_1()
            .border_color(if self.waiting { c.warn } else { c.border })
            .child(header)
            .children(self.body)
            .children(actions)
            .into_any_element()
    }
}
