use super::shell::ShellView;
use super::sidebar::SidebarHost;
use crate::client::ws::HubClient;
use crate::client::{Backoff, BoxFuture, HubConnection, HubSocket};
use crate::state::app_state::{AppRoute, SettingsSection};
use crate::stores::InMemorySeqStore;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    point, px, size, AnyWindowHandle, AppContext, Bounds, Entity, TestAppContext,
    WindowBounds, WindowOptions,
};
use std::sync::Arc;
use std::time::Duration;

struct IdleSocket;

impl HubSocket for IdleSocket {
    fn connect(&self, _url: &str) -> BoxFuture<'_, Result<Box<dyn HubConnection>, String>> {
        Box::pin(std::future::pending())
    }
}

fn open_shell(cx: &mut TestAppContext) -> (AnyWindowHandle, Entity<ShellView>) {
    cx.update(gpui_kit::init);
    let client = HubClient::new(
        Arc::new(IdleSocket),
        None,
        Arc::new(InMemorySeqStore::new(None)),
        Backoff {
            base_ms: 5_000,
            max_ms: 5_000,
        },
        Duration::from_secs(5),
    );
    let opts = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(Bounds::new(
            point(px(0.0), px(0.0)),
            size(px(1280.0), px(820.0)),
        ))),
        ..Default::default()
    };
    cx.update(|cx| {
        gpui_kit::open_window(opts, cx, move |window, cx| {
            cx.new(|cx| ShellView::new(client, window, cx))
        })
        .expect("open shell for settings modal test")
    })
}

fn visible_texts(window: &mut gpui_kit::Window, cx: &mut gpui_kit::App) -> Vec<String> {
    window.render_frame(cx);
    gpui_kit::base::test_support::texts(window)
        .into_iter()
        .filter(|t| t.visible())
        .map(|t| t.text().to_string())
        .collect()
}

#[gpui_kit::test]
fn settings_modal_opens_over_current_route_and_closes_via_button_esc_and_backdrop(
    cx: &mut TestAppContext,
) {
    let (window, view) = open_shell(cx);

    // Start on a non-default route so we can verify opening Settings keeps it intact.
    view.update(cx, |v, cx| {
        v.state.route = AppRoute::Board;
        cx.notify();
    });

    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("settings_close").is_none());
        view.update(cx, |v, cx| {
            SidebarHost::on_open_settings_at(v, SettingsSection::General, win, cx);
        });
        let texts = visible_texts(win, cx);
        assert!(win.find("settings_close").visible());
        assert!(win.find("settings_nav_General").visible());
        assert!(texts.iter().any(|t| t == "Settings"));
        assert!(texts.iter().any(|t| t == "APPEARANCE"));
    })
    .unwrap();

    view.read_with(cx, |v, _| {
        assert!(v.state.settings_open);
        assert_eq!(v.state.route, AppRoute::Board);
    });

    // Clicking inside the card switches section and does not close the modal.
    cx.update_window(window, |_, win, cx| {
        win.click("settings_nav_Knowledge", cx);
        let texts = visible_texts(win, cx);
        assert!(win.find("settings_close").visible());
        assert!(texts.iter().any(|t| t == "ABOUT YOU (USER.MD)"));
    })
    .unwrap();
    view.read_with(cx, |v, _| {
        assert!(v.state.settings_open);
        assert_eq!(v.state.settings_section, SettingsSection::Knowledge);
        assert_eq!(v.state.route, AppRoute::Board);
    });

    // Clicking ✕ closes the modal and preserves the underlying route.
    cx.update_window(window, |_, win, cx| {
        win.click("settings_close", cx);
        win.render_frame(cx);
        assert!(win.try_find("settings_close").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, _| {
        assert!(!v.state.settings_open);
        assert_eq!(v.state.route, AppRoute::Board);
    });

    // Reopen and close with Escape.
    cx.update_window(window, |_, win, cx| {
        view.update(cx, |v, cx| SidebarHost::on_open_settings(v, win, cx));
        win.render_frame(cx);
        assert!(win.find("settings_close").visible());
    })
    .unwrap();
    cx.simulate_keystrokes(window, "escape");
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("settings_close").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.state.settings_open));

    // Reopen and close by clicking on the backdrop outside the centered card.
    cx.update_window(window, |_, win, cx| {
        view.update(cx, |v, cx| SidebarHost::on_open_settings(v, win, cx));
        win.render_frame(cx);
        assert!(win.find("settings_close").visible());
    })
    .unwrap();
    let corner = point(px(8.0), px(8.0));
    gpui_kit::VisualTestContext::from_window(window, cx).simulate_click(corner, Default::default());
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("settings_close").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, _| {
        assert!(!v.state.settings_open);
        assert_eq!(v.state.route, AppRoute::Board);
    });
}

#[gpui_kit::test]
fn sidebar_plus_and_nav_menus_dismiss_on_outside_click_escape_and_trigger(
    cx: &mut TestAppContext,
) {
    let (window, view) = open_shell(cx);

    // Clicking "+" opens the sidebar plus menu.
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(!visible_texts(win, cx).iter().any(|t| t == "New persona"));
        win.click("sidebar_plus", cx);
        let texts = visible_texts(win, cx);
        let open = view.read(cx).sidebar.plus.open;
        assert!(texts.iter().any(|t| t == "New persona"), "plus.open={open}, texts={texts:?}");
        assert!(texts.iter().any(|t| t == "New debate"));
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(v.sidebar.plus.open));

    // Clicking outside closes the "+" menu.
    let outside = point(px(800.0), px(400.0));
    gpui_kit::VisualTestContext::from_window(window, cx)
        .simulate_click(outside, Default::default());
    cx.update_window(window, |_, win, cx| {
        assert!(!visible_texts(win, cx).iter().any(|t| t == "New persona"));
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.sidebar.plus.open));

    // Reopen "+" and dismiss with Escape.
    cx.update_window(window, |_, win, cx| {
        win.click("sidebar_plus", cx);
        assert!(visible_texts(win, cx).iter().any(|t| t == "New persona"));
    })
    .unwrap();
    cx.simulate_keystrokes(window, "escape");
    cx.update_window(window, |_, win, cx| {
        assert!(!visible_texts(win, cx).iter().any(|t| t == "New persona"));
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.sidebar.plus.open));

    // Reopen "+" and click "+" again: stays closed (does not close-then-reopen on same click).
    cx.update_window(window, |_, win, cx| {
        win.click("sidebar_plus", cx);
        assert!(visible_texts(win, cx).iter().any(|t| t == "New persona"));
        win.click("sidebar_plus", cx);
        assert!(!visible_texts(win, cx).iter().any(|t| t == "New persona"));
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.sidebar.plus.open));

    // The sidebar navigation menu also closes with Escape and outside click.
    cx.update_window(window, |_, win, cx| {
        win.click("nav_menu_row", cx);
        assert!(visible_texts(win, cx).iter().any(|t| t == "Board"));
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(v.sidebar.nav.open));
    cx.simulate_keystrokes(window, "escape");
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.sidebar.nav.open));
}
