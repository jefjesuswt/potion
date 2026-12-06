//! Shared, parameterised UI pieces: the GPUI column of `docs/features/componentes.md`. Screens build
//! rows, cards, pills, buttons and page scaffolds with these instead of drawing them by hand;
//! `kit_rule_test.rs` fails when the hand-made patterns come back. Missing something? Add a parameter.
mod anim;
mod bubbles;
mod buttons;
mod card;
mod fields;
mod localized;
mod page;
mod pill;
mod popover;
mod reaction;
mod row;
mod states;
mod tooltip;

pub use anim::{breathing_glow, pop_dot, pulse_ring, shake_box, spinner_ring, waiting_dots};
pub use bubbles::{agent_bubble, user_bubble};
pub use buttons::{icon_button, labeled_icon_button, pill_button, segment, IconFill, PillVariant, SegmentLook};
pub use card::{card, icon_tile};
pub use fields::{composer_shell, field, labeled, pill_input};
pub use localized::{localize, localize_with, localized_input, localized_textarea, relocalize_placeholders};
pub use page::{page, page_column, page_header, page_scroll, page_section, section, section_label, setting_row, FORM_WIDTH, READING_WIDTH};
pub use pill::{pill, soon_tag, PillSize, Tone};
pub use popover::{dismissible, popover_card, PopoverState};
pub use reaction::reaction_chip;
pub use row::{list_row, row_text, Density};
pub use states::{banner, empty_hint, empty_state, loading, progress};
pub use tooltip::text_tooltip;
