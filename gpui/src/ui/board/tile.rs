use crate::protocol::board::Card;
use crate::protocol::models::{SessionState, SessionSummary};
use crate::protocol::persona::PersonaSummary;
use crate::state::pipeline::{
    gate_summary, pipeline_steps, retries_count, retry_level, RetryLevel, StepState,
};
use crate::theme::theme_colors;
use crate::ui::mascot::mascot_avatar;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, AppContext, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    Render, SharedString, StatefulInteractiveElement, Styled, Window,
};

#[derive(Clone)]
pub struct DraggedCard(pub String);

struct DragGhost(String);
impl Render for DragGhost {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .px(px(10.0))
            .py(px(6.0))
            .rounded(px(8.0))
            .bg(gpui_kit::rgb(0x1E1F22))
            .text_xs()
            .text_color(gpui_kit::rgb(0xEDEEF1))
            .child(self.0.clone())
    }
}

pub trait CardTileHost: Sized + 'static {
    fn on_select_card(&mut self, card_id: String, cx: &mut Context<Self>);
    fn on_open_owner_chat(&mut self, session_id: String, window: &mut Window, cx: &mut Context<Self>);
}

pub fn render_card_tile<V: CardTileHost>(
    card: &Card,
    selected: bool,
    personas: &[PersonaSummary],
    sessions: &[SessionSummary],
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let c = theme_colors(dark);
    let cid_click = card.id.clone();
    let cid_drag = card.id.clone();
    let retries = retries_count(card);
    let r_lvl = retry_level(retries);
    let pipe = pipeline_steps(card);

    let owner_session = card
        .owner_session_id
        .as_deref()
        .and_then(|oid| sessions.iter().find(|s| s.id == oid));

    let mut tile = div()
        .id(SharedString::from(format!("card_tile_{}", card.id)))
        .cursor_pointer()
        .p(px(10.0))
        .rounded(px(10.0))
        .bg(if selected { c.surface3 } else { c.surface })
        .border_1()
        .border_color(if selected { c.focus } else { c.border })
        .flex()
        .flex_col()
        .gap(px(6.0))
        .on_drag(DraggedCard(cid_drag), move |d, _, _, cx| {
            let title = d.0.clone();
            cx.new(|_| DragGhost(title))
        })
        .on_click(cx.listener(move |v, _, _, cx| v.on_select_card(cid_click.clone(), cx)))
        .child(
            div()
                .flex()
                .items_start()
                .justify_between()
                .gap(px(6.0))
                .child(div().flex_1().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(Label::new(card.title.clone())))
                .children((r_lvl != RetryLevel::None).then(|| {
                    let rc = if r_lvl == RetryLevel::Alert { c.err } else { c.warn };
                    let rbg = if r_lvl == RetryLevel::Alert { c.err_bg } else { c.warn_bg };
                    div()
                        .id("retries")
                        .px(px(6.0))
                        .py(px(1.0))
                        .rounded(px(999.0))
                        .bg(rbg)
                        .text_xs()
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_color(rc)
                        .child(Label::new(format!("↻{retries}")))
                })),
        );

    if let Some(steps) = pipe {
        let oid = card.owner_session_id.clone();
        let cid_pipe = card.id.clone();
        tile = tile.child(
            div()
                .id(SharedString::from(format!("pipeline_{}", card.id)))
                .flex()
                .items_center()
                .gap(px(4.0))
                .children(steps.into_iter().enumerate().map(|(ix, (label, st))| {
                    let color = match st {
                        StepState::Done => c.ok,
                        StepState::Current => c.info,
                        StepState::Failed => c.err,
                        StepState::Todo => c.muted,
                    };
                    let node_oid = if label == "Build" { oid.clone() } else { None };
                    let node_cid = cid_pipe.clone();
                    div()
                        .id(SharedString::from(format!("pipe_{}_{}", card.id, ix)))
                        .cursor_pointer()
                        .px(px(5.0))
                        .py(px(2.0))
                        .rounded(px(6.0))
                        .bg(c.surface2)
                        .text_xs()
                        .text_color(color)
                        .on_click(cx.listener(move |v, _, window, cx| {
                            if let Some(sid) = node_oid.clone() {
                                v.on_open_owner_chat(sid, window, cx);
                            } else {
                                v.on_select_card(node_cid.clone(), cx);
                            }
                        }))
                        .child(Label::new(label))
                })),
        );
    }

    if let Some(gr) = &card.gate_run {
        tile = tile.child(
            div()
                .text_xs()
                .text_color(c.muted)
                .child(Label::new(gate_summary(gr, card.gate_failures))),
        );
    }

    if !card.assignees.is_empty() || owner_session.is_some() {
        tile = tile.child(div().flex().items_center().gap(px(4.0)).children(card.assignees.iter().map(|pid| {
            let p = personas.iter().find(|x| &x.id == pid);
            let color = p.and_then(|x| x.color.as_deref());
            let live_state: Option<SessionState> = owner_session
                .filter(|s| &s.persona_id == pid)
                .map(|s| s.state);
            mascot_avatar(color, 18.0, dark, live_state)
        })));
    }

    tile
}
