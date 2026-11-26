//! Role outfits (ADR 0023), ported from Compose `MascotOutfit.kt`. Art lives in its own 40-wide space centred on
//! x = 0: hats rest their brim on y = 0 and grow upward; neckwear hangs down from the knot at y = 0.

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub enum Hat {
    #[default]
    None,
    HardHat,
    Captain,
    Detective,
    GradCap,
    Crown,
    Wizard,
    Beanie,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub enum Neckwear {
    #[default]
    None,
    Bowtie,
    Tie,
    Scarf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub struct Outfit {
    pub hat: Hat,
    pub neck: Neckwear,
}

/// One layer of an accessory: a filled path, or a round stroke when `stroke > 0`.
pub struct OutfitLayer {
    pub d: &'static str,
    pub color: u32,
    pub stroke: f32,
}

pub const ART_WIDTH: f32 = 40.0;

const YELLOW: u32 = 0xFFC21A;
const YELLOW_DARK: u32 = 0xE09A00;
const WHITE: u32 = 0xF7F7F2;
const NAVY: u32 = 0x233A6B;
const BLACK: u32 = 0x1E2028;
const GOLD: u32 = 0xF2B634;
const TWEED: u32 = 0xA0703F;
const TWEED_DARK: u32 = 0x6F4A27;
const PURPLE: u32 = 0x5B46C9;
const RED: u32 = 0xE0444E;
const RED_DARK: u32 = 0xB02E39;

// Macros rather than `const fn`s so the layer arrays stay promotable to `'static`.
macro_rules! fill {
    ($d:expr, $c:expr) => {
        OutfitLayer { d: $d, color: $c, stroke: 0.0 }
    };
}

macro_rules! line {
    ($d:expr, $c:expr, $w:expr) => {
        OutfitLayer { d: $d, color: $c, stroke: $w }
    };
}

pub fn hat_art(hat: Hat) -> &'static [OutfitLayer] {
    match hat {
        Hat::None => &[],
        Hat::HardHat => &[
            fill!("M-16 0A16 16 0 0 1 16 0Z", YELLOW),
            fill!("M-3 -15.6Q0 -16.4 3 -15.6V-1H-3Z", YELLOW_DARK),
            fill!("M-21 -2.5H21Q23 -2.5 22 0.5Q21.5 2.5 19 2.5H-19Q-21.5 2.5 -22 0.5Q-23 -2.5 -21 -2.5Z", YELLOW_DARK),
        ],
        Hat::Captain => &[
            fill!("M-15 -5Q-22 -15 -12 -18Q0 -21 12 -18Q22 -15 15 -5Z", WHITE),
            fill!("M-15 -6.5H15V0.5H-15Z", NAVY),
            fill!("M-15 0Q0 7 15 0Q0 3 -15 0Z", BLACK),
            fill!("M0 -15.5L1.6 -12.6L4.6 -12.2L2.4 -10.1L3 -7L0 -8.5L-3 -7L-2.4 -10.1L-4.6 -12.2L-1.6 -12.6Z", GOLD),
        ],
        Hat::Detective => &[
            fill!("M-16 0Q-23 1 -25 5Q-17 5 -11 1Z M16 0Q23 1 25 5Q17 5 11 1Z", TWEED_DARK),
            fill!("M-16 0A16 15 0 0 1 16 0Z", TWEED),
            line!("M-8 -13V0 M8 -13V0 M-15 -6H15", TWEED_DARK, 1.4),
            fill!("M0 -15Q-5 -20 -6 -15Q-5 -12 0 -15Q5 -20 6 -15Q5 -12 0 -15Z", TWEED_DARK),
        ],
        Hat::GradCap => &[
            fill!("M-13 0V-9Q0 -12 13 -9V0Q0 3 -13 0Z", BLACK),
            fill!("M0 -21L24 -13L0 -6L-24 -13Z", BLACK),
            line!("M0 -13.5Q12 -12 17 -10V-1", GOLD, 1.6),
            fill!("M15 -2H19L20 3H14Z", GOLD),
        ],
        Hat::Crown => &[
            fill!("M-15 0V-14L-8 -7L0 -17L8 -7L15 -14V0Z", GOLD),
            fill!("M-15 -3H15V0H-15Z", YELLOW_DARK),
            fill!("M-2 -10.5A2 2 0 1 0 2 -10.5A2 2 0 1 0 -2 -10.5Z", RED),
        ],
        Hat::Wizard => &[
            fill!("M-13 -1Q-6 -14 -1 -30Q4 -40 12 -35Q4 -30 6 -18Q8 -8 13 -1Z", PURPLE),
            fill!("M-21 -1.5Q0 -5 21 -1.5Q23 0 21 1.5Q0 4 -21 1.5Q-23 0 -21 -1.5Z", PURPLE),
            fill!("M-1 -17L0.2 -14.5L3 -14.2L0.9 -12.4L1.5 -9.7L-1 -11.1L-3.5 -9.7L-2.9 -12.4L-5 -14.2L-2.2 -14.5Z", GOLD),
            fill!("M4 -26A1.3 1.3 0 1 0 6.6 -26A1.3 1.3 0 1 0 4 -26Z", GOLD),
        ],
        Hat::Beanie => &[
            fill!("M-15 -3A15 14 0 0 1 15 -3Z", RED),
            fill!("M-16 -5H16Q17.5 -5 17.5 -3.5V0.5Q17.5 2 16 2H-16Q-17.5 2 -17.5 0.5V-3.5Q-17.5 -5 -16 -5Z", RED_DARK),
            fill!("M-4 -18A4 4 0 1 0 4 -18A4 4 0 1 0 -4 -18Z", WHITE),
        ],
    }
}

pub fn neck_art(neck: Neckwear) -> &'static [OutfitLayer] {
    match neck {
        Neckwear::None => &[],
        Neckwear::Bowtie => &[
            fill!("M0 0L-9 -5.5Q-11.5 0 -9 5.5Z M0 0L9 -5.5Q11.5 0 9 5.5Z", RED),
            fill!("M-2.6 0A2.6 2.6 0 1 0 2.6 0A2.6 2.6 0 1 0 -2.6 0Z", RED_DARK),
        ],
        Neckwear::Tie => &[fill!("M-2.2 2L-4 14L0 18L4 14L2.2 2Z", NAVY), fill!("M-3.5 -2.5H3.5L2.5 2.5H-2.5Z", NAVY)],
        Neckwear::Scarf => &[fill!("M-20 -3Q0 3 20 -3V3Q0 9 -20 3Z", RED), fill!("M8 3L14 3L15 15L9 15Z", RED_DARK)],
    }
}
