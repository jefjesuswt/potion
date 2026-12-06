//! docs/features/chats-de-agentes.md, states 1–6, in the real shell's sidebar.
use crate::protocol::models::{SessionSummary, StartedBy};
use crate::state::agent_tasks_test::sessions_with_review;
use crate::state::app_state::AppRoute;
use crate::state::environment_pref;
use crate::state::environments::EnvChoice;
use crate::ui::env_selector_test::{open_shell, texts};
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AppContext, TestAppContext};

const ROWS: [&str; 5] = ["s-ada-1", "s-kai-1", "s-kai-2", "s-vera-1", "s-kai-3"];

fn rows_shown(win: &gpui_kit::Window) -> Vec<&'static str> {
    ROWS.into_iter().filter(|id| win.try_find(gpui_kit::ElementId::Name(format!("session_row_{id}").into())).is_some()).collect()
}

fn has(t: &[String], s: &str) -> bool {
    t.iter().any(|x| x == s)
}

#[gpui_kit::test]
fn your_chats_on_top_and_the_agent_tasks_behind_one_row(cx: &mut TestAppContext) {
    let (w, view) = open_shell(cx);

    // 1. Your list: only your two chats; the `agent_tasks` row says 1 running.
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert_eq!(rows_shown(win), ["s-ada-1", "s-kai-2"]);
        assert!(win.try_find("agent_tasks").is_some());
        assert!(has(&t, "Agent tasks") && has(&t, "1 running"), "{t:?}");
        assert!(win.try_find("agent_tasks_list").is_none());
    })
    .unwrap();

    // 2. Tasks: Ada's three, waiting first, each «from Ada»; your chats are out of the way.
    cx.update_window(w, |_, win, cx| {
        win.click("agent_tasks", cx);
        let t = texts(win, cx);
        assert!(win.try_find("agent_tasks_list").is_some());
        assert_eq!(rows_shown(win), ["s-kai-1", "s-vera-1", "s-kai-3"]);
        // Waiting for you, then the rest newest first (the queued one is newer than Vera's).
        let pos = |s: &str| t.iter().position(|x| x == s).unwrap_or_else(|| panic!("{s} missing: {t:?}"));
        assert!(pos("Waiting for permission · from Ada") < pos("Queued · from Ada") && pos("Queued · from Ada") < pos("Stopped · from Ada"), "{t:?}");
    })
    .unwrap();

    // 3. Chip Vera (Ada, Kai, Vera): only her task; again shows all.
    cx.update_window(w, |_, win, cx| {
        win.click(("agent_tasks_persona", 2usize), cx);
        win.render_frame(cx);
        assert_eq!(rows_shown(win), ["s-vera-1"]);
        win.click(("agent_tasks_persona", 2usize), cx);
        win.render_frame(cx);
        assert_eq!(rows_shown(win).len(), 3);
    })
    .unwrap();

    // 5. Open: the task's normal chat, the composer lets you write (steer).
    cx.update_window(w, |_, win, cx| {
        win.click("session_row_s-kai-1", cx);
        win.render_frame(cx);
        assert!(win.try_find("send_btn").is_some());
        assert!(win.try_find("composer_queued_notice").is_none() && win.try_find("composer_offline_notice").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, _| {
        assert_eq!(*v.state.nav.route(), AppRoute::Chat { session_id: Some("s-kai-1".into()), persona_id: None });
    });

    // The environment selector filters them too: kitto has no tasks, so no row.
    environment_pref::set(EnvChoice::Env("/home/user/coding/kitto".into()));
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("agent_tasks").is_none());
        assert_eq!(rows_shown(win), ["s-kai-2"]);
    })
    .unwrap();
}

#[gpui_kit::test]
fn a_hub_review_is_a_task_and_without_tasks_there_is_no_row(cx: &mut TestAppContext) {
    let (w, view) = open_shell(cx);

    // 4. The hub's review: «Review», not in your list.
    view.update(cx, |v, cx| {
        v.state.set_sessions(sessions_with_review());
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        let review = || gpui_kit::ElementId::Name("session_row_s-vera-review".into());
        assert!(win.try_find(review()).is_none(), "not in your list");
        win.click("agent_tasks", cx);
        let t = texts(win, cx);
        assert!(win.try_find(review()).is_some());
        assert!(has(&t, "Ready · Review"), "{t:?}");
    })
    .unwrap();

    // 6. Every session is yours: no `agent_tasks` row, all of them in your list.
    view.update(cx, |v, cx| {
        let mine: Vec<SessionSummary> = v.state.sessions.iter().cloned().map(|mut s| {
            s.started_by = Some(StartedBy::You);
            s
        }).collect();
        v.state.set_sessions(mine);
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("agent_tasks").is_none() && win.try_find("agent_tasks_list").is_none());
        assert_eq!(rows_shown(win), ROWS);
    })
    .unwrap();
}
