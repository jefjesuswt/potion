//! Visual check of the GPUI mascots: every role persona at 18/24/36/96 px in each state, light and dark.
//! `cargo run --example mascot_gallery`
use gpui_kit::{
    div, px, rgb, size, AppContext, Bounds, Context, IntoElement, ParentElement, Render, Styled, Window,
    WindowBounds, WindowOptions,
};
use potion_gpui::protocol::persona::PersonaSummary;
use potion_gpui::ui::mascot::{mascot_avatar, mascot_look, MascotLook, MascotState};

struct Gallery;

fn persona(role: &str, color: &str) -> PersonaSummary {
    serde_json::from_value(serde_json::json!({ "id": role, "name": role, "role": role, "model": "m", "color": color }))
        .unwrap()
}

fn panel(dark: bool) -> impl IntoElement {
    let roles = [("coordinador", "violet"), ("worker", "teal"), ("verificador", "honey"), ("revisor", "azure")];
    let mut col = div().flex().flex_col().gap(px(28.0)).p(px(24.0)).bg(rgb(if dark { 0x1A1B1E } else { 0xFFFFFF }));
    for (role, color) in roles {
        let look = MascotLook::of(Some(&persona(role, color)));
        let mut row = div().flex().items_end().gap(px(22.0)).pt(px(30.0));
        for size in [18.0, 24.0, 36.0, 96.0] {
            row = row.child(mascot_look(&look, size, dark, MascotState::Idle));
        }
        for state in MascotState::ALL {
            row = row.child(mascot_look(&look, 36.0, dark, state));
        }
        col = col.child(row);
    }
    col.child(div().flex().gap(px(22.0)).child(mascot_avatar(Some("berry"), 24.0, dark, None)).child(mascot_avatar(None, 24.0, dark, None)))
}

impl Render for Gallery {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div().flex().size_full().child(panel(false)).child(panel(true))
    }
}

fn main() {
    gpui_kit::application().run(|cx| {
        gpui_kit::init(cx);
        let bounds = Bounds::centered(None, size(px(1500.0), px(760.0)), cx);
        let options = WindowOptions { window_bounds: Some(WindowBounds::Windowed(bounds)), ..Default::default() };
        gpui_kit::open_window(options, cx, |_, cx| cx.new(|_| Gallery)).unwrap();
    });
}
