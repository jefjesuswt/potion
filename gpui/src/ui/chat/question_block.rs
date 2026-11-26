//! One question of a set: title, context and either its controls (pending) or its answer (read-only).
use super::question_inputs::QuestionInputs;
use super::questions::QuestionsHost;
use crate::i18n::tr;
use crate::protocol::questions::{OTHER_OPTION_ID, Question, QuestionAnswer, QuestionOption};
use crate::theme::{theme_colors, PotionColors};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::component::radio::Radio;
use gpui_kit::{div, px, AnyElement, Context, Div, FontWeight, IntoElement, ParentElement, SharedString, Styled};

/// Small rounded tag (Compose `Chip`).
pub fn chip(text: &'static str, fg: gpui_kit::Hsla, bg: gpui_kit::Hsla) -> Div {
    div().flex_none().px(px(8.0)).py(px(1.0)).rounded_full().bg(bg).child(Label::new(tr(text)).text_size(px(11.0)).font_weight(FontWeight::SEMIBOLD).text_color(fg))
}

fn heading(q: &Question, c: &PotionColors) -> Div {
    let title = if q.is_key() { format!("★ {}", q.title) } else { q.title.clone() };
    div()
        .flex()
        .items_start()
        .gap(px(8.0))
        .child(div().flex_none().pt(px(1.0)).child(Label::new(SharedString::from(q.id.clone())).text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted)))
        .child(div().flex_1().min_w_0().child(Label::new(SharedString::from(title)).text_sm().font_weight(FontWeight::SEMIBOLD)))
        .children(q.header.as_ref().map(|h| div().flex_none().px(px(8.0)).py(px(1.0)).rounded_full().bg(c.surface3).child(Label::new(SharedString::from(h.clone())).text_size(px(11.0)).text_color(c.muted))))
        .children(q.decided.is_some().then(|| chip("Decided", c.ok, c.ok_bg)))
}

fn shell(q: &Question, c: &PotionColors) -> Div {
    div()
        .flex()
        .flex_col()
        .gap(px(8.0))
        .p(px(14.0))
        .rounded(px(16.0))
        .bg(c.surface2)
        .child(heading(q, c))
        .children(q.context.as_ref().map(|t| div().pl(px(4.0)).text_xs().text_color(c.muted).whitespace_normal().child(t.clone())))
}

fn option_body(o: &QuestionOption, c: &PotionColors) -> Div {
    div()
        .flex()
        .flex_col()
        .gap(px(2.0))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(6.0))
                .child(Label::new(SharedString::from(o.text.clone())).text_sm())
                .children((o.recommended == Some(true)).then(|| chip("Recommended", c.info, c.info_bg))),
        )
        .children(o.detail.as_ref().map(|d| div().text_xs().text_color(c.muted).child(d.clone())))
}

/// Controls of a pending question: radio or checkboxes (with "Other" last) and the note field.
pub fn pending_question<V: QuestionsHost>(set_id: &str, q: &Question, chosen: &[String], inputs: &QuestionInputs, dark: bool, cx: &mut Context<V>) -> AnyElement {
    let c = theme_colors(dark);
    let other = QuestionOption { id: OTHER_OPTION_ID.into(), text: tr("Other: I'll write it below").into(), detail: None, recommended: None };
    let options: Vec<&QuestionOption> = if q.is_open() { vec![] } else { q.options.iter().chain(std::iter::once(&other)).collect() };
    let rows = options.into_iter().map(|o| {
        let id = SharedString::from(format!("q_{set_id}_{}_{}", q.id, o.id));
        let checked = chosen.iter().any(|x| x == &o.id);
        let (sid, qid, oid) = (set_id.to_string(), q.id.clone(), o.id.clone());
        let on_click = cx.listener(move |v, _: &bool, _, cx| v.on_pick_question_option(sid.clone(), qid.clone(), oid.clone(), cx));
        let body = option_body(o, &c);
        if q.is_multiple() {
            Checkbox::new(id).checked(checked).on_click(on_click).child(body).into_any_element()
        } else {
            Radio::new(id).checked(checked).on_click(on_click).child(body).into_any_element()
        }
    });
    shell(q, &c)
        .child(div().flex().flex_col().gap(px(8.0)).pl(px(4.0)).children(rows))
        .children(inputs.note(set_id, &q.id).map(|i| div().pt(px(2.0)).child(Input::new(i))))
        .into_any_element()
}

/// A decided question, or an answered/expired one shown read-only.
pub fn readonly_question(q: &Question, answer: Option<&QuestionAnswer>, dark: bool) -> AnyElement {
    let c = theme_colors(dark);
    let body: AnyElement = if let Some(d) = &q.decided {
        div().pl(px(4.0)).text_sm().child(d.clone()).into_any_element()
    } else if let Some(a) = answer {
        let chosen: Vec<String> = a
            .options
            .iter()
            .filter(|o| o.as_str() != OTHER_OPTION_ID)
            .map(|o| q.options.iter().find(|x| &x.id == o).map(|x| x.text.clone()).unwrap_or_else(|| o.clone()))
            .collect();
        div()
            .pl(px(4.0))
            .flex()
            .flex_col()
            .gap(px(2.0))
            .children((!chosen.is_empty()).then(|| Label::new(SharedString::from(format!("→ {}", chosen.join(" + ")))).text_sm().font_weight(FontWeight::MEDIUM)))
            .children((!a.note.is_empty()).then(|| Label::new(SharedString::from(a.note.clone())).text_sm().text_color(c.muted)))
            .into_any_element()
    } else {
        div().pl(px(4.0)).child(Label::new(tr("No answer")).text_sm().text_color(c.muted)).into_any_element()
    };
    shell(q, &c).child(body).into_any_element()
}
