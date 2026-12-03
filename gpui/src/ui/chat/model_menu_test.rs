use super::model_labels::{build_model_rows, ModelMenuRow};
use super::model_menu::{render_composer_footer, ModelMenuHost, ModelPickerState};
use crate::protocol::models::{EffortLevel, PermissionMode, SessionSettings};
use crate::protocol::persona::{ModelOption, CLAUDE, OPENCODE};
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    div, px, AnyWindowHandle, AppContext, Context, Entity, IntoElement, ParentElement, Render,
    Styled, TestAppContext, Window, WindowOptions,
};

struct MenuTestHarness {
    settings: SessionSettings,
    models: Vec<ModelOption>,
    runtime: String,
    picker: ModelPickerState,
}

impl ModelMenuHost for MenuTestHarness {
    fn model_picker(&self) -> &ModelPickerState {
        &self.picker
    }

    fn model_picker_mut(&mut self) -> &mut ModelPickerState {
        &mut self.picker
    }

    fn on_settings_change(&mut self, next: SessionSettings, cx: &mut Context<Self>) {
        self.settings = next;
        cx.notify();
    }
}

impl Render for MenuTestHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .flex()
            .flex_col()
            .justify_end()
            .p(px(16.0))
            .child(render_composer_footer(
                self,
                &self.settings,
                &self.models,
                &self.runtime,
                0,
                None,
                800.0,
                true,
                cx,
            ))
    }
}

fn opencode_models(count: usize) -> Vec<ModelOption> {
    (0..count)
        .map(|i| ModelOption {
            value: format!("opencode/model-{i:02}"),
            display_name: format!("Model {i:02}"),
            efforts: vec![EffortLevel::Low, EffortLevel::Medium, EffortLevel::High],
            runtime: OPENCODE.to_string(),
        })
        .collect()
}

fn open_menu_harness(
    cx: &mut TestAppContext,
    settings: SessionSettings,
    models: Vec<ModelOption>,
    runtime: &str,
) -> (AnyWindowHandle, Entity<MenuTestHarness>) {
    cx.update(gpui_kit::init);
    let rt = runtime.to_string();
    cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, move |_, cx| {
            cx.new(|cx| MenuTestHarness {
                settings,
                models,
                runtime: rt,
                picker: ModelPickerState::new(cx),
            })
        })
        .expect("open menu test window")
    })
}

fn click_model_btn(cx: &mut TestAppContext, window: AnyWindowHandle) {
    cx.update_window(window, |_, window, cx| {
        window.render_frame(cx);
        window.click("model_effort_btn", cx);
        window.render_frame(cx);
    })
    .unwrap();
}

#[gpui_kit::test]
fn opencode_selected_top_opens_at_top(cx: &mut TestAppContext) {
    let models = opencode_models(40);
    let settings = SessionSettings {
        model: "opencode/model-00".into(),
        effort: Some(EffortLevel::Medium),
        permission_mode: PermissionMode::Default,
    };
    let (window, view) = open_menu_harness(cx, settings, models, OPENCODE);
    click_model_btn(cx, window);

    let (offset_y, popup_h) = view.read_with(cx, |v, _| {
        let off = v.picker.scroll_handle.offset().y;
        let h = v.picker.scroll_handle.bounds().size.height;
        (off, h)
    });
    assert!(popup_h > px(0.0));
    assert!(offset_y >= px(-10.0), "top model should start near top, got {offset_y:?}");
}

#[gpui_kit::test]
fn opencode_selected_bottom_scrolls_selected_into_view_on_open(cx: &mut TestAppContext) {
    let models = opencode_models(40);
    let settings = SessionSettings {
        model: "opencode/model-39".into(),
        effort: Some(EffortLevel::Medium),
        permission_mode: PermissionMode::Default,
    };
    let (rows, selected_ix, _) = build_model_rows(&settings, &models, OPENCODE);
    let selected_ix = selected_ix.expect("model-39 should be present");
    assert!(rows.len() > 40);

    let (window, view) = open_menu_harness(cx, settings, models, OPENCODE);
    click_model_btn(cx, window);

    let (offset_y, item_bounds, popup_bounds) = view.read_with(cx, |v, _| {
        let sh = &v.picker.scroll_handle;
        (sh.offset().y, sh.bounds_for_item(selected_ix), sh.bounds())
    });
    assert!(offset_y < px(-100.0), "bottom model should scroll popup down, got {offset_y:?}");
    let item_bounds = item_bounds.expect("selected item should have measured bounds");
    let visible_top = item_bounds.top() + offset_y;
    let visible_bottom = item_bounds.bottom() + offset_y;
    assert!(
        visible_top >= popup_bounds.top() - px(2.0)
            && visible_bottom <= popup_bounds.bottom() + px(2.0),
        "selected item ({visible_top:?}..{visible_bottom:?}) should be visible inside {:?}..{:?}",
        popup_bounds.top(),
        popup_bounds.bottom()
    );
}

#[gpui_kit::test]
fn claude_few_models_fit_without_scrolling(cx: &mut TestAppContext) {
    let models = vec![
        ModelOption { value: "opus".into(), display_name: "Opus 5.5".into(), efforts: vec![EffortLevel::Medium, EffortLevel::High], runtime: CLAUDE.into() },
        ModelOption { value: "sonnet".into(), display_name: "Sonnet 5.5".into(), efforts: vec![EffortLevel::Medium, EffortLevel::High], runtime: CLAUDE.into() },
        ModelOption { value: "haiku".into(), display_name: "Haiku 5.5".into(), efforts: vec![], runtime: CLAUDE.into() },
    ];
    let settings = SessionSettings {
        model: "haiku".into(),
        effort: None,
        permission_mode: PermissionMode::Auto,
    };
    let (rows, _, _) = build_model_rows(&settings, &models, CLAUDE);
    assert!(matches!(rows.first(), Some(ModelMenuRow::Title(t)) if t == "Model"));

    let (window, view) = open_menu_harness(cx, settings, models, CLAUDE);
    click_model_btn(cx, window);

    let max_offset = view.read_with(cx, |v, _| v.picker.scroll_handle.max_offset().y);
    assert!(max_offset <= px(1.0), "few claude models should fit without scroll, max_offset={max_offset:?}");
}

#[gpui_kit::test]
fn model_effort_and_mode_menus_close_on_escape_outside_click_and_trigger(cx: &mut TestAppContext) {
    let models = vec![
        ModelOption { value: "opus".into(), display_name: "Opus 5.5".into(), efforts: vec![EffortLevel::Medium, EffortLevel::High], runtime: CLAUDE.into() },
        ModelOption { value: "sonnet".into(), display_name: "Sonnet 5.5".into(), efforts: vec![EffortLevel::Medium, EffortLevel::High], runtime: CLAUDE.into() },
    ];
    let settings = SessionSettings {
        model: "sonnet".into(),
        effort: Some(EffortLevel::Medium),
        permission_mode: PermissionMode::Default,
    };
    let (window, view) = open_menu_harness(cx, settings, models, CLAUDE);
    let outside = gpui_kit::point(px(24.0), px(24.0));

    // Model menu: Escape closes it.
    click_model_btn(cx, window);
    view.read_with(cx, |v, _| assert!(v.picker.model.open));
    cx.simulate_keystrokes(window, "escape");
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("model_menu_popup").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.picker.model.open));

    // Model menu: outside click closes it; clicking trigger again stays closed.
    click_model_btn(cx, window);
    gpui_kit::VisualTestContext::from_window(window, cx).simulate_click(outside, Default::default());
    view.read_with(cx, |v, _| assert!(!v.picker.model.open));
    click_model_btn(cx, window);
    view.read_with(cx, |v, _| assert!(v.picker.model.open));
    click_model_btn(cx, window);
    view.read_with(cx, |v, _| assert!(!v.picker.model.open));

    // Effort subpage: Escape and outside click both close and reset effort_page.
    click_model_btn(cx, window);
    cx.update_window(window, |_, win, cx| {
        win.click("effort_entry", cx);
        win.render_frame(cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(v.picker.model.open && v.picker.effort_page));
    cx.simulate_keystrokes(window, "escape");
    view.read_with(cx, |v, _| assert!(!v.picker.model.open && !v.picker.effort_page));

    click_model_btn(cx, window);
    cx.update_window(window, |_, win, cx| {
        win.click("effort_entry", cx);
        win.render_frame(cx);
    })
    .unwrap();
    gpui_kit::VisualTestContext::from_window(window, cx).simulate_click(outside, Default::default());
    view.read_with(cx, |v, _| assert!(!v.picker.model.open && !v.picker.effort_page));

    // Permission mode menu: Escape, outside click, and re-clicking trigger close it.
    let click_mode = |cx: &mut TestAppContext| {
        cx.update_window(window, |_, win, cx| {
            win.render_frame(cx);
            win.click("permission_mode_btn", cx);
            win.render_frame(cx);
        })
        .unwrap();
    };
    click_mode(cx);
    view.read_with(cx, |v, _| assert!(v.picker.mode.open));
    cx.simulate_keystrokes(window, "escape");
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("mode_menu_popup").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.picker.mode.open));

    click_mode(cx);
    gpui_kit::VisualTestContext::from_window(window, cx).simulate_click(outside, Default::default());
    view.read_with(cx, |v, _| assert!(!v.picker.mode.open));

    click_mode(cx);
    view.read_with(cx, |v, _| assert!(v.picker.mode.open));
    click_mode(cx);
    view.read_with(cx, |v, _| assert!(!v.picker.mode.open));
}
