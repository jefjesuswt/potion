//! docs/features/selector-environment.md, states 1–5 and 7, in the real shell (sidebar + board).
use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, HubConnection, HubSocket};
use crate::protocol::persona::PersonaSummary;
use crate::state::app_state::AppRoute;
use crate::state::environments_test::{example, fixtures};
use crate::stores::InMemorySeqStore;
use crate::ui::shell::ShellView;
use crate::ui::sidebar::SidebarHost;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{AnyWindowHandle, AppContext, Entity, TestAppContext, WindowOptions};
use std::sync::Arc;
use std::time::Duration;

struct NoSocket;
impl HubSocket for NoSocket {
    fn connect(&self, _: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(async { Err("offline".to_string()) })
    }
}

pub(crate) fn open_shell(cx: &mut TestAppContext) -> (AnyWindowHandle, Entity<ShellView>) {
    cx.update(gpui_kit::init);
    let client = HubClient::new(Arc::new(NoSocket), None, Arc::new(InMemorySeqStore::new(None)), Backoff::default(), Duration::from_secs(5));
    let options = WindowOptions {
        window_bounds: Some(gpui_kit::WindowBounds::Windowed(gpui_kit::Bounds::new(
            gpui_kit::point(gpui_kit::px(0.0), gpui_kit::px(0.0)),
            gpui_kit::size(gpui_kit::px(1400.0), gpui_kit::px(1000.0)),
        ))),
        ..Default::default()
    };
    let (w, view) = cx.update(|cx| gpui_kit::open_window(options, cx, move |window, cx| cx.new(|cx| ShellView::new(client, window, cx))).unwrap());
    let (sessions, cards) = fixtures();
    let personas: Vec<PersonaSummary> = example("personas.json");
    view.update(cx, |v, cx| {
        v.sidebar.expanded.extend(personas.iter().map(|p| p.id.clone()));
        v.state.personas = personas.into();
        v.state.set_sessions(sessions);
        v.board.update(cx, |b, cx| b.set_cards(cards, cx));
        cx.notify();
    });
    (w, view)
}

pub(crate) fn texts(win: &mut gpui_kit::Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win).into_iter().filter(|t| t.visible()).map(|t| t.text().to_string()).collect()
}

const POTION_ROWS: [&str; 4] = ["session_row_s-ada-1", "session_row_s-kai-1", "session_row_s-vera-1", "session_row_s-kai-3"];
const KITTO_ROW: &str = "session_row_s-kai-2";

fn rows_shown(win: &gpui_kit::Window) -> Vec<&'static str> {
    POTION_ROWS.iter().chain([&KITTO_ROW]).copied().filter(|id| win.try_find(*id).is_some()).collect()
}

#[gpui_kit::test]
fn the_selector_filters_the_sidebar_and_the_board_with_one_choice(cx: &mut TestAppContext) {
    let (w, view) = open_shell(cx);

    // 1. All: the selector says so and the 5 sessions are there.
    cx.update_window(w, |_, win, cx| {
        win.render_frame(cx);
        assert_eq!(win.within("sidebar_env").find("env_selector").label(), Some("All environments"));
        assert_eq!(rows_shown(win), ["session_row_s-ada-1", KITTO_ROW], "your chats; the rest are agent tasks");
        assert!(win.try_find("env_empty").is_none());
    })
    .unwrap();

    // 2. Menu: all, potion (newest), kitto; no «No environment» (every chat has a folder).
    cx.update_window(w, |_, win, cx| {
        win.within("sidebar_env").click("env_selector", cx);
        let t = texts(win, cx);
        assert!(win.try_find("env_option_all").is_some());
        assert!(win.try_find(("env_option", 0usize)).is_some() && win.try_find(("env_option", 1usize)).is_some());
        assert!(win.try_find(("env_option", 2usize)).is_none());
        assert!(win.try_find("env_option_none").is_none());
        let pos = |s: &str| t.iter().rposition(|x| x == s).unwrap_or_else(|| panic!("{s} missing: {t:?}"));
        assert!(pos("All environments") < pos("potion") && pos("potion") < pos("kitto"), "{t:?}");
    })
    .unwrap();

    // 3. potion: its chat (its 3 agent tasks are behind `agent_tasks`), not the kitto one; the board keeps its 7 cards.
    cx.update_window(w, |_, win, cx| {
        win.click(("env_option", 0usize), cx);
        win.render_frame(cx);
        assert!(win.try_find("env_menu").is_none(), "choosing closes the menu");
        assert_eq!(win.within("sidebar_env").find("env_selector").label(), Some("potion"));
        assert_eq!(rows_shown(win), ["session_row_s-ada-1"]);
    })
    .unwrap();
    view.update(cx, |v, cx| SidebarHost::on_navigate(v, AppRoute::Board, cx));
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert_eq!(win.within("board_env").find("env_selector").label(), Some("potion"), "the board shows the same choice");
        assert!(t.iter().any(|x| x == "Notificaciones push con acciones"), "{t:?}");
        assert!(!t.iter().any(|x| x == "Carrito: total con descuento"));
    })
    .unwrap();

    // 4. kitto, chosen on the board: the board and the sidebar follow.
    cx.update_window(w, |_, win, cx| {
        win.within("board_env").click("env_selector", cx);
        win.click(("env_option", 1usize), cx);
        let t = texts(win, cx);
        assert!(t.iter().any(|x| x == "Carrito: total con descuento"), "{t:?}");
        assert!(!t.iter().any(|x| x == "Notificaciones push con acciones"));
        assert_eq!(win.within("sidebar_env").find("env_selector").label(), Some("kitto"));
        assert_eq!(rows_shown(win), [KITTO_ROW]);
    })
    .unwrap();
}

#[gpui_kit::test]
fn an_environment_without_sessions_says_so_and_new_sessions_propose_its_folder(cx: &mut TestAppContext) {
    let (w, view) = open_shell(cx);
    crate::state::environment_pref::set(crate::state::environments::EnvChoice::Env("/home/user/coding/potion".into()));

    // 5. Empty: only the kitto chat is left; potion stays chosen and says it has nothing.
    view.update(cx, |v, cx| {
        let kitto: Vec<_> = v.state.sessions.iter().filter(|s| s.id == "s-kai-2").cloned().collect();
        v.state.set_sessions(kitto);
        v.board.update(cx, |b, cx| b.set_cards(vec![], cx));
        cx.notify();
    });
    cx.update_window(w, |_, win, cx| {
        let t = texts(win, cx);
        assert!(win.try_find("env_empty").is_some());
        assert!(t.iter().any(|x| x == "No sessions in potion"), "{t:?}");
        assert_eq!(win.within("sidebar_env").find("env_selector").label(), Some("potion"));
        assert!(rows_shown(win).is_empty());
    })
    .unwrap();

    // 7. «+» → New session proposes potion's folder (the newest folder used is kitto's).
    cx.update_window(w, |_, win, cx| {
        win.click("sidebar_plus", cx);
        win.click("loose_new", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert_eq!(v.state.nav.draft_project_dir(), Some("/home/user/coding/potion")));
}
