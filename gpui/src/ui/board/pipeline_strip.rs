//! Full-width 4-stage pipeline strip (`Build · Gates · Review · Done`) for board cards
//! (`docs/features/pipeline.md`, states 2, 3, 5, 6, 7, 10–12).
use super::tile::CardTileHost;
use crate::protocol::board::Card;
use crate::protocol::models::SessionSummary;
use crate::protocol::persona::PersonaSummary;
use crate::state::pipeline::{
    pipeline_steps, retries_count, retry_level, step_activity, step_tooltip, RetryLevel,
    StepActivity, StepState, STEP_SLUGS,
};
use crate::theme::PotionColors;
use crate::ui::kit::{
    pill, pop_dot, pulse_ring, shake_box, spinner_ring, text_tooltip, waiting_dots, PillSize, Tone,
};
use gpui_kit::base::TestSupportExt;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, Hsla, InteractiveElement, IntoElement, ParentElement,
    SharedString, StatefulInteractiveElement, Styled,
};

fn step_color(st: StepState, c: PotionColors) -> Hsla {
    match st {
        StepState::Done => c.ok,
        StepState::Current => c.info,
        StepState::Failed => c.err,
        StepState::Todo => c.muted,
    }
}

/// Renders the animated dot node for one step according to its [`StepActivity`].
fn step_visual(
    card_id: &str,
    ix: usize,
    epoch: u32,
    st: StepState,
    activity: StepActivity,
    c: PotionColors,
) -> AnyElement {
    let color = step_color(st, c);
    let anim_id = SharedString::from(format!("pipe_anim_{card_id}_{ix}_{epoch}"));
    let core_dot = || {
        let dot_color = if st == StepState::Todo && activity == StepActivity::Idle {
            color.opacity(0.45)
        } else {
            color
        };
        div().size(px(8.0)).rounded_full().bg(dot_color)
    };

    match activity {
        StepActivity::Running => div()
            .relative()
            .size(px(16.0))
            .flex()
            .items_center()
            .justify_center()
            .child(spinner_ring(anim_id, 16.0, color))
            .child(div().absolute().size(px(6.0)).rounded_full().bg(color))
            .into_any_element(),
        StepActivity::Waiting => div()
            .flex()
            .flex_col()
            .items_center()
            .gap(px(2.0))
            .child(core_dot())
            .child(waiting_dots(anim_id, color))
            .into_any_element(),
        StepActivity::Ready => div()
            .relative()
            .size(px(16.0))
            .flex()
            .items_center()
            .justify_center()
            .child(pulse_ring(anim_id, 16.0, c.info))
            .child(div().absolute().size(px(6.0)).rounded_full().bg(c.info))
            .into_any_element(),
        StepActivity::Passed => pop_dot(anim_id, 8.0, color).into_any_element(),
        StepActivity::Failed => shake_box(anim_id, core_dot(), 3.0).into_any_element(),
        StepActivity::Idle => div()
            .size(px(16.0))
            .flex()
            .items_center()
            .justify_center()
            .child(core_dot())
            .into_any_element(),
    }
}

/// Renders the full-width pipeline strip for `card`, or `None` when the card hasn't started yet.
#[allow(clippy::too_many_arguments)]
pub fn render_pipeline_strip<V: CardTileHost>(
    card: &Card,
    personas: &[PersonaSummary],
    sessions: &[SessionSummary],
    prev_steps: Option<[StepState; 4]>,
    step_gens: [u32; 4],
    compact: bool,
    c: PotionColors,
    cx: &mut Context<V>,
) -> Option<impl IntoElement + use<V>> {
    let steps = pipeline_steps(card)?;
    let retries = retries_count(card);
    let r_lvl = retry_level(retries);
    let retry_chip = (r_lvl != RetryLevel::None).then(|| {
        let tone = if r_lvl == RetryLevel::Alert { Tone::Err } else { Tone::Warn };
        pill(format!("↻{retries}"), tone, PillSize::Small, c).id("retries")
    });

    let activities: [StepActivity; 4] = std::array::from_fn(|ix| {
        step_activity(
            card,
            ix,
            steps[ix].1,
            prev_steps.map(|p| p[ix]),
            sessions,
            personas,
        )
    });

    let mut nodes: Vec<AnyElement> = Vec::with_capacity(7);
    for (ix, (name, st)) in steps.iter().copied().enumerate() {
        if ix > 0 {
            let prev_done = steps[ix - 1].1 == StepState::Done;
            nodes.push(
                div()
                    .flex_1()
                    .min_w(px(8.0))
                    .h(px(2.0))
                    .bg(if prev_done { c.ok.opacity(0.65) } else { c.border })
                    .into_any_element(),
            );
        }
        let slug = STEP_SLUGS[ix];
        let tip = step_tooltip(ix, card, st, activities[ix]);
        let oid = card.owner_session_id.clone();
        let cid = card.id.clone();
        let visual = step_visual(&card.id, ix, step_gens[ix], st, activities[ix], c);
        let step_el = div()
            .id(SharedString::from(format!("pipeline_step_{slug}")))
            .flex_none()
            .cursor_pointer()
            .flex()
            .flex_col()
            .items_center()
            .tooltip(text_tooltip("pipeline_step_tip", tip, c))
            .on_click(cx.listener(move |v, _, window, cx| {
                cx.stop_propagation();
                if ix == 0 {
                    match oid.clone() {
                        Some(sid) => v.on_open_owner_chat(sid, window, cx),
                        None => v.on_select_card(cid.clone(), cx),
                    }
                } else {
                    v.on_select_card(cid.clone(), cx);
                }
            }))
            .child(visual)
            .test_support()
            .into_any_element();
        let _ = name;
        nodes.push(step_el);
    }

    let focused = steps
        .iter()
        .find(|(_, st)| *st != StepState::Done)
        .copied()
        .or_else(|| steps.last().copied());

    let footer = if compact {
        div()
            .w_full()
            .flex()
            .items_center()
            .justify_between()
            .gap(px(6.0))
            .children(focused.map(|(lbl, st)| {
                div()
                    .min_w_0()
                    .truncate()
                    .text_xs()
                    .font_weight(FontWeight::MEDIUM)
                    .text_color(step_color(st, c))
                    .child(lbl)
            }))
            .children(retry_chip)
            .into_any_element()
    } else {
        div()
            .w_full()
            .flex()
            .flex_col()
            .gap(px(4.0))
            .child(
                div()
                    .w_full()
                    .flex()
                    .items_center()
                    .justify_between()
                    .children(steps.iter().map(|(lbl, st)| {
                        div()
                            .text_size(px(11.0))
                            .font_weight(if matches!(st, StepState::Current | StepState::Failed) {
                                FontWeight::MEDIUM
                            } else {
                                FontWeight::NORMAL
                            })
                            .text_color(step_color(*st, c))
                            .child(*lbl)
                    })),
            )
            .children(retry_chip.map(|chip| div().flex().justify_end().child(chip)))
            .into_any_element()
    };

    Some(
        div()
            .id(SharedString::from(format!("pipeline_{}", card.id)))
            .w_full()
            .flex()
            .flex_col()
            .gap(px(4.0))
            .child(div().w_full().flex().items_center().children(nodes))
            .child(footer)
            .test_support(),
    )
}
