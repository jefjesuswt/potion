use super::artifacts::{project_name, render_artifacts_area, ArtifactsHost};
use crate::client::ConnectionState;
use crate::protocol::browser::{Artifact, ArtifactVersion};
use crate::state::app_state::AppState;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AppContext, Context, IntoElement, Render, TestAppContext, Window, WindowOptions};

struct Harness {
    app: AppState,
    opened: Vec<(String, String)>,
}

impl ArtifactsHost for Harness {
    fn on_open_artifact(&mut self, project_dir: String, name: String, _: &mut Context<Self>) {
        self.opened.push((project_dir, name));
    }
}

impl Render for Harness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        render_artifacts_area(self, &self.app, cx)
    }
}

fn artifact(dir: &str, name: &str, title: &str, latest: u32) -> Artifact {
    Artifact {
        project_dir: dir.into(),
        name: name.into(),
        title: title.into(),
        entry: "index.html".into(),
        latest,
        versions: (1..=latest).map(|v| ArtifactVersion { version: v, created_at: i64::from(v), session_id: None }).collect(),
    }
}

#[test]
fn project_name_is_the_last_folder() {
    assert_eq!(project_name("/home/u/proyectos/potion/"), "potion");
    assert_eq!(project_name("potion"), "potion");
}

#[gpui_kit::test]
fn artifacts_page_lists_every_project_and_opens_one(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let (window, view) = cx.update(|cx| {
        gpui_kit::open_window(WindowOptions::default(), cx, |_, cx| {
            cx.new(|_| Harness { app: AppState::new(ConnectionState::NotPaired), opened: Vec::new() })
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
        v.app.panel.browser.upsert_artifact(artifact("/p/web", "landing", "Landing", 1));
        v.app.panel.browser.upsert_artifact(artifact("/p/potion", "demo", "Demo", 2));
        v.app.panel.browser.upsert_artifact(artifact("/p/potion", "demo", "Demo", 3));
        cx.notify();
    });
    let t = texts(cx);
    assert!(t.iter().any(|t| t == "demo · v3 · potion"), "newest version, one row per artifact: {t:?}");
    assert!(t.iter().any(|t| t == "landing · v1 · web"));
    assert!(!t.iter().any(|t| t.contains("v2")));
    cx.update_window(window, |_, w, cx| {
        assert_eq!(w.find("artifact_open:potion/demo").label(), Some("Open"));
        w.click("artifact_open:potion/demo", cx);
    })
    .unwrap();
    view.update(cx, |v, _| assert_eq!(v.opened, vec![("/p/potion".to_string(), "demo".to_string())]));
}
