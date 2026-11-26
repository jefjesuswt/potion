//! Potion mascots for the GPUI client: each one is a full-colour SVG built from the shared SPEC
//! (`design/mascots/`) and drawn with `img()`. Static frames; overlays use the spec's reduced-motion look.
mod anchors;
mod look;
mod outfit;
mod spec;
mod spec_data;
mod svg;
#[cfg(test)]
mod svg_test;

pub use look::{hat_for_role, mascot_state, MascotLook};
pub use outfit::{Hat, Neckwear, Outfit};
pub use spec::{palette, shapes, MascotState};
pub use svg::{build_svg, MascotSpec};

use crate::protocol::models::SessionState;
use crate::protocol::persona::PersonaSummary;
use gpui_kit::{div, img, px, rgb, Hsla, Image, ImageFormat, IntoElement, ParentElement, Styled};
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::Arc;

/// Shape used when a caller only knows the colour (same as Compose for a missing persona).
const FALLBACK_SHAPE: &str = "circle";

/// Palette fill for a colour id (legacy names accepted), e.g. for accents next to the avatar.
pub fn mascot_fill(color_id: Option<&str>, dark: bool) -> Hsla {
    rgb(spec::color(color_id.unwrap_or(spec::DEFAULT_COLOR)).fill(dark)).into()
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

/// Mascot from an explicit look and state (pickers, legends, previews).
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
