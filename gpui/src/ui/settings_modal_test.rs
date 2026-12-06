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

/// Todo el texto pintado, visible o no (la sección puede quedar bajo el pliegue).
fn all_texts(window: &mut gpui_kit::Window, cx: &mut gpui_kit::App) -> Vec<String> {
    window.render_frame(cx);
    gpui_kit::base::test_support::texts(window)
        .into_iter()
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
        v.state.nav.navigate(AppRoute::Board);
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

    view.read_with(cx, |v, cx| {
        assert!(v.settings.read(cx).open);
        assert_eq!(*v.state.nav.route(), AppRoute::Board);
    });

    // Clicking inside the card switches section and does not close the modal.
    cx.update_window(window, |_, win, cx| {
        win.click("settings_nav_Knowledge", cx);
        let texts = visible_texts(win, cx);
        assert!(win.find("settings_close").visible());
        assert!(texts.iter().any(|t| t == "ABOUT YOU (USER.MD)"));
    })
    .unwrap();
    view.read_with(cx, |v, cx| {
        assert!(v.settings.read(cx).open);
        assert_eq!(v.settings.read(cx).section, SettingsSection::Knowledge);
        assert_eq!(*v.state.nav.route(), AppRoute::Board);
    });

    // Clicking ✕ closes the modal and preserves the underlying route.
    cx.update_window(window, |_, win, cx| {
        win.click("settings_close", cx);
        win.render_frame(cx);
        assert!(win.try_find("settings_close").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, cx| {
        assert!(!v.settings.read(cx).open);
        assert_eq!(*v.state.nav.route(), AppRoute::Board);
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
    view.read_with(cx, |v, cx| assert!(!v.settings.read(cx).open));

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
    view.read_with(cx, |v, cx| {
        assert!(!v.settings.read(cx).open);
        assert_eq!(*v.state.nav.route(), AppRoute::Board);
    });
}

#[gpui_kit::test]
fn sidebar_plus_and_nav_menus_dismiss_on_outside_click_escape_and_trigger(
    cx: &mut TestAppContext,
) {
    let (window, view) = open_shell(cx);

    // Clicking "+" opens the sidebar plus menu right below "+" (4 px gap, right-aligned).
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(!visible_texts(win, cx).iter().any(|t| t == "New persona"));
        win.click("sidebar_plus", cx);
        let texts = visible_texts(win, cx);
        let open = view.read(cx).sidebar.plus.open;
        assert!(texts.iter().any(|t| t == "New persona"), "plus.open={open}, texts={texts:?}");
        assert!(texts.iter().any(|t| t == "New debate"));

        let plus_b = win.find("sidebar_plus").bounds();
        let menu_b = win.find("sidebar_plus_menu").bounds();
        let gap = menu_b.top() - plus_b.bottom();
        assert!(
            (gap - px(4.0)).abs() <= px(1.5),
            "plus menu should sit 4 px below trigger: plus={plus_b:?}, menu={menu_b:?}, gap={gap:?}"
        );
        let right_diff = (menu_b.right() - plus_b.right()).abs();
        assert!(
            right_diff <= px(1.5),
            "plus menu right edge should align with '+' button: plus={plus_b:?}, menu={menu_b:?}"
        );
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

    // The sidebar navigation menu expands upward inside the Menu button's own width with zero gap,
    // and dismisses on Escape, outside click, and re-clicking the Menu row.
    cx.update_window(window, |_, win, cx| {
        let closed_row_b = win.find("nav_menu_row").bounds();
        win.click("nav_menu_row", cx);
        assert!(visible_texts(win, cx).iter().any(|t| t == "Board"));

        let row_b = win.find("nav_menu_row").bounds();
        let list_b = win.find("nav_menu_list").bounds();
        assert!(
            (list_b.size.width - row_b.size.width).abs() <= px(1.5),
            "nav list must match Menu button width: list={list_b:?}, row={row_b:?}"
        );
        assert!(
            (list_b.left() - row_b.left()).abs() <= px(1.5),
            "nav list must align horizontally with Menu button: list={list_b:?}, row={row_b:?}"
        );
        assert!(
            (row_b.top() - list_b.bottom()).abs() <= px(1.5),
            "nav list must touch Menu row with no gap: list={list_b:?}, row={row_b:?}"
        );
        assert!(
            (row_b.bottom() - closed_row_b.bottom()).abs() <= px(1.5),
            "Menu row stays anchored at bottom when expanded: closed={closed_row_b:?}, open={row_b:?}"
        );
        assert!(win.try_find("nav_menu_item_board").is_some());
        assert!(win.try_find("nav_menu_item_settings").is_some());
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(v.sidebar.nav.open));
    cx.simulate_keystrokes(window, "escape");
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.sidebar.nav.open));

    // Reopen nav menu and close by clicking outside, then reopen and toggle closed via nav_menu_row.
    cx.update_window(window, |_, win, cx| {
        win.click("nav_menu_row", cx);
        win.render_frame(cx);
        assert!(win.try_find("nav_menu_list").is_some());
    })
    .unwrap();
    gpui_kit::VisualTestContext::from_window(window, cx)
        .simulate_click(outside, Default::default());
    cx.update_window(window, |_, win, cx| {
        win.render_frame(cx);
        assert!(win.try_find("nav_menu_list").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.sidebar.nav.open));

    cx.update_window(window, |_, win, cx| {
        win.click("nav_menu_row", cx);
        win.render_frame(cx);
        assert!(win.try_find("nav_menu_list").is_some());
        win.click("nav_menu_row", cx);
        win.render_frame(cx);
        assert!(win.try_find("nav_menu_list").is_none());
    })
    .unwrap();
    view.read_with(cx, |v, _| assert!(!v.sidebar.nav.open));
}

#[gpui_kit::test]
fn settings_notifications_shows_desktop_placeholder(cx: &mut TestAppContext) {
    let (window, view) = open_shell(cx);
    cx.update_window(window, |_, win, cx| {
        view.update(cx, |v, cx| {
            SidebarHost::on_open_settings_at(v, SettingsSection::Notifications, win, cx);
        });
        win.render_frame(cx);
        // La fila vive bajo notifications_desktop (el detalle no sale como texto visible).
        let want = gpui_kit::ElementId::Name("notifications_desktop".into());
        let hit = gpui_kit::base::test_support::texts(win)
            .into_iter()
            .any(|t| t.path().contains(&want));
        assert!(hit, "sin fila de escritorio");
        let texts = all_texts(win, cx);
        assert!(
            !texts.iter().any(|t| t.contains("ntfy")),
            "sigue el falso push: {texts:?}",
        );
    })
    .unwrap();
}
