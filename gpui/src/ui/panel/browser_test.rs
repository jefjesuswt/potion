use super::browser::{render_browser_panel, BrowserHost};
use super::browser_input::{cdp_modifiers, key_payload, page_point};
use crate::protocol::browser::{Artifact, ArtifactVersion, BrowserFrame, BrowserMousePayload, BrowserState, BrowserTab, HistoryAction};
use crate::state::browser_state::BrowserPaneState;
use gpui_kit::component::input::InputState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    bounds, point, px, size, AppContext, Bounds, Context, Entity, FocusHandle, IntoElement, Keystroke, Modifiers, Pixels,
    Render, TestAppContext, Window, WindowOptions,
};
use std::cell::Cell;
use std::rc::Rc;

const DIR: &str = "/repo";
/// 2×2 white JPEG (same as protocol/examples/browser-frame.json).
const JPEG: &str = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0CiiigD//2Q==";

fn running(tabs: &[(&str, &str)]) -> BrowserState {
    BrowserState {
        project_dir: DIR.into(),
        running: true,
        tabs: tabs.iter().map(|(id, title)| BrowserTab { target_id: (*id).into(), url: format!("https://{id}.test/"), title: (*title).into() }).collect(),
        active_target_id: tabs.first().map(|(id, _)| (*id).into()),
        error: None,
    }
}

#[test]
fn keys_map_to_dom_names_and_shortcuts_keep_modifiers() {
    let ks = |key: &str, ch: Option<&str>, m: Modifiers| Keystroke { modifiers: m, key: key.into(), key_char: ch.map(Into::into) };
    assert_eq!(key_payload(&ks("enter", None, Modifiers::default())), Some(("Enter".into(), None)));
    assert_eq!(key_payload(&ks("left", None, Modifiers::default())), Some(("ArrowLeft".into(), None)));
    assert_eq!(key_payload(&ks("a", Some("A"), Modifiers::default())), Some(("A".into(), Some("A".into()))));
    assert_eq!(key_payload(&ks("space", Some(" "), Modifiers::default())), Some((" ".into(), Some(" ".into()))));
    let ctrl_shift = Modifiers { control: true, shift: true, ..Default::default() };
    assert_eq!(cdp_modifiers(&ctrl_shift), 2 | 8);
}

#[test]
fn clicks_map_from_the_painted_frame_to_page_pixels() {
    let b: Bounds<Pixels> = bounds(point(px(100.0), px(50.0)), size(px(400.0), px(300.0)));
    // The page is 800×600 but painted at 400×300: a click in the middle is (400, 300) on the page.
    assert_eq!(page_point(point(px(300.0), px(200.0)), b, 800.0, 600.0), (400.0, 300.0));
    assert_eq!(page_point(point(px(0.0), px(0.0)), b, 800.0, 600.0), (0.0, 0.0));
}

#[test]
fn pane_state_ignores_other_projects_and_recycles_frames() {
    let mut pane = BrowserPaneState::default();
    pane.show_project(DIR.into());
    pane.apply_state(BrowserState { project_dir: "/other".into(), ..running(&[("a", "A")]) });
    assert!(pane.state.is_none());
    pane.apply_state(running(&[("a", "A")]));
    assert_eq!(pane.active_url(), Some("https://a.test/"));
    let frame = BrowserFrame { project_dir: DIR.into(), target_id: "a".into(), data: JPEG.into(), width: 800.0, height: 600.0 };
    pane.apply_frame(frame.clone());
    pane.apply_frame(frame.clone());
    assert!(pane.frame.is_none(), "frames decode at paint time, not on arrival");
    pane.decode_pending();
    pane.apply_frame(frame.clone());
    pane.decode_pending();
    pane.decode_pending();
    assert_eq!(pane.frame.as_ref().map(|f| (f.width, f.height)), Some((800.0, 600.0)));
    assert_eq!(pane.stale_frames.len(), 1, "the replaced frame waits to free its texture");
    pane.apply_frame(BrowserFrame { data: "not-base64!".into(), ..frame });
    pane.decode_pending();
    assert_eq!(pane.stale_frames.len(), 1, "bad frames are dropped");
}

struct Harness {
    pane: BrowserPaneState,
    focus: FocusHandle,
    url: Entity<InputState>,
    bounds: Rc<Cell<Option<Bounds<Pixels>>>>,
}

impl BrowserHost for Harness {
    fn browser_focus(&self) -> &FocusHandle { &self.focus }
    fn browser_url_input(&self) -> &Entity<InputState> { &self.url }
    fn browser_bounds(&self) -> Rc<Cell<Option<Bounds<Pixels>>>> { self.bounds.clone() }
    fn on_browser_start(&mut self, _: &mut Context<Self>) {}
    fn on_browser_history(&mut self, _: HistoryAction, _: &mut Context<Self>) {}
    fn on_browser_select_tab(&mut self, _: String, _: &mut Context<Self>) {}
    fn on_browser_mouse(&mut self, _: BrowserMousePayload, _: &mut Context<Self>) {}
    fn on_browser_key(&mut self, _: String, _: Option<String>, _: u8, _: &mut Context<Self>) {}
    fn on_toggle_artifacts(&mut self, _: &mut Context<Self>) {}
    fn on_open_artifact(&mut self, _: String, _: &mut Context<Self>) {}
}

impl Render for Harness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        render_browser_panel(self, &self.pane, true, cx)
    }
}

#[gpui_kit::test]
fn browser_pane_renders_idle_live_tabs_and_artifacts(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, |window, cx| {
            let url = cx.new(|cx| InputState::new(window, cx));
            let mut pane = BrowserPaneState::default();
            pane.show_project(DIR.into());
            cx.new(|cx| Harness { pane, focus: cx.focus_handle(), url, bounds: Rc::default() })
        })
        .unwrap()
    });
    cx.update_window(window, |_, w, cx| {
        w.render_frame(cx);
        assert_eq!(w.find("browser_start").label(), Some("Open browser"));
        assert_eq!(w.find("browser_reload").label(), Some("↻"));
    })
    .unwrap();

    view.update(cx, |v, cx| {
        v.pane.apply_state(running(&[("a", "Google"), ("b", "Demo")]));
        v.pane.apply_frame(BrowserFrame { project_dir: DIR.into(), target_id: "a".into(), data: JPEG.into(), width: 2.0, height: 2.0 });
        v.pane.decode_pending();
        assert!(v.pane.frame.is_some(), "the fixture JPEG decodes");
        v.pane.artifacts_open = true;
        v.pane.upsert_artifact(Artifact {
            project_dir: DIR.into(),
            name: "demo".into(),
            title: "Demo".into(),
            entry: "index.html".into(),
            latest: 2,
            versions: vec![ArtifactVersion { version: 1, created_at: 1, session_id: None }, ArtifactVersion { version: 2, created_at: 2, session_id: None }],
        });
        cx.notify();
    });
    cx.update_window(window, |_, w, cx| {
        w.render_frame(cx);
        assert!(w.try_find("browser_start").is_none());
        assert_eq!(w.find("browser_tab:a").label(), Some("Google"));
        assert_eq!(w.find("browser_tab:b").label(), Some("Demo"));
        assert_eq!(w.find("artifact:demo").label(), Some("Demo · v2"));
        assert_eq!(w.find("browser_artifacts_close").label(), Some("✕"));
        assert!(w.try_find("browser_artifacts").is_none(), "Artifacts lives in the bottom menu, not the toolbar");
    })
    .unwrap();

    view.update(cx, |v, cx| {
        v.pane.apply_state(BrowserState { running: false, error: Some("Chromium exited.".into()), ..running(&[]) });
        cx.notify();
    });
    cx.update_window(window, |_, w, cx| {
        w.render_frame(cx);
        assert_eq!(w.find("browser_start").label(), Some("Open browser"));
        let texts: Vec<String> = gpui_kit::base::test_support::texts(w).into_iter().map(|t| t.text().to_string()).collect();
        assert!(texts.iter().any(|t| t == "Chromium exited."));
    })
    .unwrap();
}
