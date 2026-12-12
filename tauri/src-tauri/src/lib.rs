//! Tauri shell for the single web UI (docs/web-migration.md §1.6).
//! One 1280×820 window on the hub's web origin, the native bridge from §1.4 and a dev
//! `.desktop` entry. The web does the protocol, the UI and the connection states.
pub mod bridge;
pub mod desktop;
pub mod launch;
pub mod token_store;

use clap::Parser;
use tauri::{WebviewUrl, WebviewWindowBuilder, WindowEvent};
use token_store::{TokenState, TokenStore};

pub fn run() {
    let cli = launch::Cli::parse();
    if cli.uninstall_desktop {
        match desktop::uninstall() {
            Ok(()) => println!("Potion desktop entry removed"),
            Err(e) => eprintln!("Could not remove the desktop entry: {e}"),
        }
        return;
    }
    if cli.install_desktop {
        let Ok(exec) = std::env::current_exe() else {
            eprintln!("Could not find the running binary");
            return;
        };
        match desktop::install(&exec, include_bytes!("../icons/icon.png")) {
            Ok(entry) => println!("{}", entry.display()),
            Err(e) => eprintln!("Could not write the desktop entry: {e}"),
        }
        return;
    }

    let target = launch::resolve_target(&cli);
    let store = TokenStore::default();
    let token = target
        .explicit_token
        .clone()
        .or_else(|| store.get())
        .or_else(|| launch::is_local(&target.web_url).then(|| launch::read_token(&target.home)).flatten());
    eprintln!(
        "potion-tauri: {} (token: {})",
        target.web_url,
        if token.is_some() { "yes" } else { "no" }
    );

    let state = TokenState::new(store, token);
    let web_url = target.web_url.clone();

    tauri::Builder::default()
        .manage(state)
        .manage(bridge::PresenceState::default())
        .invoke_handler(tauri::generate_handler![
            bridge::get_token,
            bridge::set_token,
            bridge::clear_token,
            bridge::set_presence
        ])
        .setup(move |app| {
            let url: tauri::Url = web_url
                .parse()
                .map_err(|e| format!("invalid web url {web_url}: {e}"))?;
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("Potion")
                .inner_size(launch::WINDOW_WIDTH, launch::WINDOW_HEIGHT)
                .initialization_script(bridge::SCRIPT)
                .on_page_load(|window, payload| {
                    if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                        let _ = window.eval(
                            "if (document.hasFocus()) window.dispatchEvent(new Event('focus'));",
                        );
                    }
                })
                .build()?;

            // The web sends `client.presence` on DOM focus/blur. Tauri's window event also covers
            // minimize/workspace switches, where the webview may not get one; mirror it into the DOM.
            let focus_window = window.clone();
            window.on_window_event(move |event| {
                let Some(foreground) = focused(event) else {
                    return;
                };
                let name = if foreground { "focus" } else { "blur" };
                let _ = focus_window.eval(format!("window.dispatchEvent(new Event('{name}'))"));
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the Potion window");
}

fn focused(event: &WindowEvent) -> Option<bool> {
    match event {
        WindowEvent::Focused(foreground) => Some(*foreground),
        _ => None,
    }
}
