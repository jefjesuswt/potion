use super::new_chat::{folder_name, render_new_chat_welcome, NewChatDraft, NewChatHost};
use crate::protocol::persona::PersonaSummary;
use crate::state::app_state::recent_folders_from;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    point, px, size, AppContext, Bounds, Context, IntoElement, ParentElement, PathPromptOptions,
    Render, Styled, TestAppContext, Window, WindowBounds, WindowOptions,
};
use std::path::PathBuf;

#[test]
fn recent_folders_skips_chats_deduplicates_and_caps_at_five() {
    let dirs = [
        "/code/alpha",
        "/home/yo/.potion/chats",
        "/code/alpha",
        "C:\\Users\\yo\\.potion\\chats",
        "C:\\code\\beta",
        "/code/gamma",
        "/code/delta",
        "/code/epsilon",
        "/code/zeta",
    ];
    assert_eq!(
        recent_folders_from(dirs),
        vec![
            "/code/alpha",
            "C:\\code\\beta",
            "/code/gamma",
            "/code/delta",
            "/code/epsilon",
        ]
    );
    assert_eq!(folder_name("/code/alpha/"), "alpha");
    assert_eq!(folder_name("C:\\code\\beta"), "beta");
}

struct NewChatHarness {
    persona: PersonaSummary,
    selected: Option<String>,
    recent: Vec<String>,
}

impl NewChatHost for NewChatHarness {
    fn on_select_new_chat_folder(&mut self, dir: Option<String>, cx: &mut Context<Self>) {
        self.selected = dir;
        cx.notify();
    }

    fn on_browse_new_chat_folder(&mut self, cx: &mut Context<Self>) {
        let rx = cx.prompt_for_paths(PathPromptOptions {
            files: false,
            directories: true,
            multiple: false,
            prompt: Some("Choose project folder".into()),
        });
        cx.spawn(async move |this, cx| {
            if let Ok(Ok(Some(paths))) = rx.await {
                if let Some(dir) = paths.into_iter().next() {
                    let path_str = dir.to_string_lossy().into_owned();
                    let _ = this.update(cx, |v, cx| {
                        v.selected = Some(path_str);
                        cx.notify();
                    });
                }
            }
        })
        .detach();
    }
}

impl Render for NewChatHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let draft = NewChatDraft { local_browse: true,
            project_dir: self.selected.as_deref(),
            settings: None,
            recent_folders: &self.recent,
        };
        gpui_kit::div()
            .size_full()
            .flex()
            .flex_col()
            .child(render_new_chat_welcome(&self.persona, &draft, true, cx))
    }
}

#[gpui_kit::test]
fn new_chat_picker_selects_recent_no_env_and_native_folder_dialog(cx: &mut TestAppContext) {
    cx.update(gpui_kit::init);
    let persona = PersonaSummary {
        id: "kai".into(),
        name: "Kai".into(),
        role: "worker".into(),
        model: "sonnet".into(),
        color: Some("teal".into()),
        shape: None,
        effort: None,
        permission_mode: Default::default(),
        runtime: "claude".into(),
        memory_chars: None,
    };
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(900.0), px(720.0)),
        ))),
        ..Default::default()
    };
    let (w, view) = cx.update(|cx| {
        gpui_kit::open_window(opts, cx, |_, cx| {
            cx.new(|_| NewChatHarness {
                persona,
                selected: Some("/repo/one".into()),
                recent: vec!["/repo/one".into(), "/repo/two".into()],
            })
        })
        .unwrap()
    });

    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        let all: Vec<String> = gpui_kit::base::test_support::texts(win)
            .into_iter()
            .filter(|t| t.visible())
            .map(|t| t.text().to_string())
            .collect();
        assert!(all.iter().any(|t| t == "What are we working on?"));
        assert!(all.iter().any(|t| t == "one"));
        assert!(all.iter().any(|t| t == "two"));
        assert!(all.iter().any(|t| t == "No environment"));
        assert!(all.iter().any(|t| t == "Browse folders…"));

        // Pick "No environment"
        win.click("new_chat_no_env", cx);
        win.render_frame(cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert_eq!(v.selected, None));

    // Click "Browse folders…" and respond via simulated native folder dialog.
    cx.update_window(w, |_, win, cx| {
        win.click("new_chat_browse_folder", cx);
        win.render_frame(cx);
    })
    .unwrap();
    assert!(cx.did_prompt_for_paths());
    cx.simulate_path_prompt_response(|opts| {
        assert!(opts.directories && !opts.files && !opts.multiple);
        Some(vec![PathBuf::from("/picked/project")])
    });
    cx.run_until_parked();
    view.read_with(cx, |v, _| {
        assert_eq!(v.selected.as_deref(), Some("/picked/project"));
    });
}
