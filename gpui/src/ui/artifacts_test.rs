use super::artifacts::{project_name, render_artifact_view, render_artifacts_area, ArtifactsHost};
use super::panel::screen::{Screen, ScreenHost};
use crate::client::ConnectionState;
use crate::protocol::browser::{Artifact, ArtifactVersion, BrowserMousePayload, BrowserState, ARTIFACT_VIEWER};
use crate::state::app_state::AppState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AppContext, Bounds, Context, FocusHandle, IntoElement, Pixels, Render, TestAppContext, Window, WindowOptions};
use std::cell::Cell;
use std::rc::Rc;

/// 1×1 PNG, like the hub's previews.
const PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

struct Harness {
    app: AppState,
    viewing: bool,
    focus: FocusHandle,
    bounds: Rc<Cell<Option<Bounds<Pixels>>>>,
    to_browser: Vec<String>,
}

impl ScreenHost for Harness {
    fn screen_focus(&self, _: Screen) -> &FocusHandle { &self.focus }
    fn screen_bounds(&self, _: Screen) -> Rc<Cell<Option<Bounds<Pixels>>>> { self.bounds.clone() }
    fn on_screen_mouse(&mut self, _: Screen, _: BrowserMousePayload, _: &mut Context<Self>) {}
    fn on_screen_key(&mut self, _: Screen, _: String, _: Option<String>, _: u8, _: &mut Context<Self>) {}
}

impl ArtifactsHost for Harness {
    fn on_view_artifact(&mut self, _: String, _: String, _: &mut Context<Self>) {}
    fn on_close_artifact(&mut self, _: &mut Context<Self>) { self.viewing = false; }
    fn on_open_artifact_in_browser(&mut self, _: String, name: String, _: &mut Context<Self>) { self.to_browser.push(name); }
}

impl Render for Harness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        if self.viewing {
            render_artifact_view(self, &self.app, "/p/potion", "demo", cx).into_any_element()
        } else {
            render_artifacts_area(&self.app, 10 * 3_600_000, cx).into_any_element()
        }
    }
}

fn artifact(dir: &str, name: &str, title: &str, latest: u32) -> Artifact {
    Artifact {
        project_dir: dir.into(),
        name: name.into(),
        title: title.into(),
        entry: "index.html".into(),
        latest,
        versions: (1..=latest).map(|v| ArtifactVersion { version: v, created_at: i64::from(v) * 3_600_000, session_id: None }).collect(),
    }
}

#[test]
fn project_name_is_the_last_folder() {
    assert_eq!(project_name("/home/u/proyectos/potion/"), "potion");
    assert_eq!(project_name("potion"), "potion");
}

#[test]
fn library_keeps_one_card_per_artifact_and_knows_stale_previews() {
    let mut app = AppState::new(ConnectionState::NotPaired);
    app.artifacts.set_library(vec![artifact("/p/web", "landing", "Landing", 1), artifact("/p/potion", "demo", "Demo", 2)]);
    assert_eq!(app.artifacts.library[0].name, "demo", "newest first");
    assert!(app.artifacts.set_thumb(("/p/potion".into(), "demo".into()), 2, PNG).is_none());
    assert_eq!(app.artifacts.stale_thumbs(), vec![("/p/web".to_string(), "landing".to_string())]);
    app.artifacts.upsert(artifact("/p/potion", "demo", "Demo", 3));
    assert_eq!(app.artifacts.library.len(), 2);
    assert!(app.artifacts.stale_thumbs().contains(&("/p/potion".to_string(), "demo".to_string())), "v3 needs a new preview");
}

#[gpui_kit::test]
fn gallery_shows_cards_and_the_viewer_shows_the_artifact(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, |_, cx| {
            cx.new(|cx| Harness { app: AppState::new(ConnectionState::NotPaired), viewing: false, focus: cx.focus_handle(), bounds: Rc::default(), to_browser: Vec::new() })
        })
        .unwrap()
    });
    let texts = |cx: &mut TestAppContext| {
        cx.update_window(window, |_, w, cx| {
            w.render_frame(cx);
            gpui_kit::base::test_support::texts(w).into_iter().map(|t| t.text().to_string()).collect::<Vec<_>>()
        })
        .unwrap()
    };
    assert!(texts(cx).iter().any(|t| t == "No artifacts yet"));

    view.update(cx, |v, cx| {
        v.app.artifacts.set_library(vec![artifact("/p/web", "landing", "Landing", 1), artifact("/p/potion", "demo", "Demo", 2)]);
        v.app.artifacts.set_thumb(("/p/potion".into(), "demo".into()), 2, PNG);
        cx.notify();
    });
    let t = texts(cx);
    assert!(t.iter().any(|t| t == "Demo") && t.iter().any(|t| t == "v2 · potion · 8 h ago"), "{t:?}");
    assert!(t.iter().any(|t| t == "No preview yet"), "landing has no preview yet");

    view.update(cx, |v, cx| {
        v.viewing = true;
        v.app.sessions = Default::default();
        v.app.artifacts.viewer.show_project(ARTIFACT_VIEWER.into());
        v.app.artifacts.viewer.apply_state(BrowserState { project_dir: ARTIFACT_VIEWER.into(), running: true, tabs: vec![], active_target_id: None, error: None });
        cx.notify();
    });
    assert!(texts(cx).iter().any(|t| t == "Opening…"), "running but no frame yet");
    cx.update_window(window, |_, w, cx| {
        assert!(w.try_find("artifact_open_in_browser").is_none(), "no session in that project");
        w.click("artifact_close", cx);
    })
    .unwrap();
    view.update(cx, |v, _| assert!(!v.viewing));
}
