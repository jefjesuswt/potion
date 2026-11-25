use super::mascot::{mascot_avatar, mascot_fill};
use crate::protocol::models::SessionState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{div, AppContext, Context, IntoElement, ParentElement, Render, TestAppContext, Window, WindowOptions};

struct MascotHarness;

impl Render for MascotHarness {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        div()
            .child(mascot_avatar(Some("teal"), 24.0, true, Some(SessionState::Running)))
            .child(mascot_avatar(Some("amber"), 24.0, false, Some(SessionState::WaitingPermission)))
            .child(mascot_avatar(Some("berry"), 24.0, true, Some(SessionState::Error)))
            .child(mascot_avatar(Some("slate"), 18.0, true, Some(SessionState::Stopped)))
            .child(mascot_avatar(None, 28.0, false, None))
    }
}

#[test]
fn mascot_fill_differs_between_ink_dark_and_light() {
    assert_ne!(mascot_fill(None, true), mascot_fill(None, false));
    assert_eq!(mascot_fill(Some("teal"), true), mascot_fill(Some("teal"), false));
}

#[gpui_kit::test]
fn mascot_renders_animated_and_static_states(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (w, _) = cx
        .update(|cx| {
            gpui_kit::open_window(WindowOptions::default(), cx, |_, cx| cx.new(|_| MascotHarness))
                .unwrap()
        });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
    })
    .unwrap();
}
