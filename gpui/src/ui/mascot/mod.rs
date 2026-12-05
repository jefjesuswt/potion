//! Potion mascots for the GPUI client: animated vector mascots driven by a single shared clock per
//! window (`docs/features/mascotas-animadas.md`, `design/mascots/PORTING.md`), plus static SVG frames
//! for pickers and contact sheets.
mod anchors;
mod animator;
mod anims;
mod clock;
mod expression;
mod fidget;
mod keyframes;
mod life;
mod look;
mod outfit;
mod overlays;
mod paint;
mod paths;
pub mod reactions;
mod spec;
mod spec_data;
mod states;
mod svg;
#[cfg(test)]
mod engine_test;
#[cfg(test)]
mod svg_test;

pub use expression::Expression;
pub use look::{hat_for_role, mascot_state, MascotLook};
pub use outfit::{Hat, Neckwear, Outfit};
pub use reactions::MascotReaction;
pub use spec::{palette, shapes, MascotState};
pub use svg::{build_svg, MascotSpec};

use crate::protocol::models::SessionState;
use crate::protocol::persona::PersonaSummary;
use gpui_kit::base::TestSupportExt;
use gpui_kit::{
    canvas, div, img, px, rgb, Bounds, Hsla, Image, ImageFormat, InteractiveElement, IntoElement,
    ParentElement, SharedString, StatefulInteractiveElement, Styled,
};
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::Arc;

/// Shape used when a caller only knows the colour (same as Compose for a missing persona).
const FALLBACK_SHAPE: &str = "circle";

/// Palette fill for a colour id (legacy names accepted), e.g. for accents next to the avatar.
pub fn mascot_fill(color_id: Option<&str>, dark: bool) -> Hsla {
    rgb(spec::color(color_id.unwrap_or(spec::DEFAULT_COLOR)).fill(dark)).into()
}

/// Animated mascot rendered natively via GPUI `paint_path`, driven by the window's single shared clock.
/// Exposes test tags `mascot_<persona_slug>` and `mascot_activity` (value = state tag) via `test_support()`.
pub fn animated_mascot(
    instance_key: String,
    persona_slug: &str,
    look: &MascotLook,
    size_px: f32,
    dark: bool,
    state: MascotState,
) -> impl IntoElement + use<> {
    let key = instance_key;
    let shape = spec::shape(&look.shape);
    let color = spec::color(&look.color);
    let tier = spec::tier(size_px);
    let primary = look.primary;
    let outfit = look.outfit;
    let activity_tag = state.activity_tag();
    let slug = if persona_slug.is_empty() { "assistant" } else { persona_slug };
    let outer_id = SharedString::from(format!("mascot_{slug}"));
    let label = SharedString::from(slug.to_string());

    let draw = canvas(
        |_, _, _| (),
        move |bounds, (), window, cx| {
            let pad = px(size_px * 0.35);
            let cull_bounds = Bounds::new(
                gpui_kit::point(bounds.origin.x - pad, bounds.origin.y - pad),
                gpui_kit::size(bounds.size.width + pad * 2.0, bounds.size.height + pad * 2.0),
            );
            if !cull_bounds.intersects(&window.content_mask().bounds) {
                return;
            }
            let reduced_motion = cx.reduce_motion() || crate::theme::pref::reduce_motion();
            let input = animator::MascotInput { color, state, tier, dark, reduced_motion };
            let frame = clock::sample_visible(window, &key, input);
            paint::paint_mascot(window, bounds, shape, tier, &frame, primary, dark, outfit);
        },
    )
    .size_full();

    div()
        .id(outer_id)
        .relative()
        .flex_none()
        .w(px(size_px))
        .h(px(size_px))
        .aria_label(label)
        .aria_value(activity_tag)
        .child(
            div()
                .id("mascot_activity")
                .absolute()
                .inset_0()
                .aria_value(activity_tag)
                .child(draw)
                .test_support(),
        )
        .test_support()
}

/// Animated mascot for a known persona, using its id for `mascot_<persona>`.
pub fn animated_persona_mascot(
    instance_key: String,
    persona: &PersonaSummary,
    size_px: f32,
    dark: bool,
    state: MascotState,
) -> impl IntoElement + use<> {
    animated_mascot(instance_key, &persona.id, &MascotLook::of(Some(persona)), size_px, dark, state)
}

/// Animated mascot for an optional persona (falls back to `mascot_assistant`).
pub fn animated_mascot_for(
    instance_key: String,
    persona: Option<&PersonaSummary>,
    size_px: f32,
    dark: bool,
    state: MascotState,
) -> impl IntoElement + use<> {
    let slug = persona.map_or("assistant", |p| p.id.as_str());
    animated_mascot(instance_key, slug, &MascotLook::of(persona), size_px, dark, state)
}

/// Mascot for a colour only: default shape, no outfit, no coordinator star.
pub fn mascot_avatar(color_id: Option<&str>, size_px: f32, dark: bool, status: Option<SessionState>) -> impl IntoElement + use<> {
    let look = MascotLook {
        shape: FALLBACK_SHAPE.into(),
        color: color_id.unwrap_or(spec::DEFAULT_COLOR).into(),
        primary: false,
        outfit: Outfit::default(),
    };
    mascot_look(&look, size_px, dark, mascot_state(status))
}

/// Mascot for a persona: its shape and colour, the role's hat and the coordinator star.
pub fn persona_mascot(persona: &PersonaSummary, size_px: f32, dark: bool, status: Option<SessionState>) -> impl IntoElement + use<> {
    mascot_for(Some(persona), size_px, dark, status)
}

/// Like [`persona_mascot`], falling back to the default look when the persona isn't known.
pub fn mascot_for(persona: Option<&PersonaSummary>, size_px: f32, dark: bool, status: Option<SessionState>) -> impl IntoElement + use<> {
    mascot_look(&MascotLook::of(persona), size_px, dark, mascot_state(status))
}

/// Static mascot from an explicit look and state (pickers, legends, previews).
pub fn mascot_look(look: &MascotLook, size_px: f32, dark: bool, state: MascotState) -> impl IntoElement + use<> {
    let image = cached_image(look, size_px, dark, state);
    let (w, h) = (size_px * svg::VIEW_W / 100.0, size_px * svg::VIEW_H / 100.0);
    div().relative().flex_none().w(px(size_px)).h(px(size_px)).child(
        img(image)
            .absolute()
            .left(px(-size_px * svg::PAD_X / 100.0))
            .top(px(-size_px * svg::PAD_TOP / 100.0))
            .w(px(w))
            .h(px(h)),
    )
}

type Key = (MascotLook, u32, bool, MascotState);

fn cached_image(look: &MascotLook, size_px: f32, dark: bool, state: MascotState) -> Arc<Image> {
    thread_local! {
        static CACHE: RefCell<HashMap<Key, Arc<Image>>> = RefCell::new(HashMap::new());
    }
    let key: Key = (look.clone(), (size_px * 10.0).round() as u32, dark, state);
    CACHE.with(|c| {
        c.borrow_mut()
            .entry(key)
            .or_insert_with(|| {
                let svg = build_svg(&MascotSpec {
                    shape: spec::shape(&look.shape),
                    color: spec::color(&look.color),
                    state,
                    size_px,
                    dark,
                    primary: look.primary,
                    outfit: look.outfit,
                });
                Arc::new(Image::from_bytes(ImageFormat::Svg, svg.into_bytes()))
            })
            .clone()
    })
}

#[cfg(test)]
pub(crate) fn test_clock_stats(window: &gpui_kit::Window) -> (bool, usize, usize) {
    clock::clock_stats(window)
}

#[cfg(test)]
pub(crate) fn test_reset_window_clock(window: &gpui_kit::Window) {
    clock::reset_window_clock(window);
}
