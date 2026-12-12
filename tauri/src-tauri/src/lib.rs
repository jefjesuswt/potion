//! Tauri shell for the single web UI (docs/web-migration.md §1.6).
//! One 1280×820 window. A local bootstrap page waits for the hub (starting it first when
//! `hubCommand` is configured), then navigates to the hub's web origin; the native bridge
//! from §1.4 is injected into both pages. The web does the protocol, the UI and the states.
pub mod bridge;
pub mod desktop;
pub mod hub_launcher;
pub mod launch;
pub mod token_store;

use std::time::Duration;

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

    let target = match launch::resolve_target(&cli) {
        Ok(target) => target,
        Err(e) => {
            eprintln!("potion-tauri: {e}");
            std::process::exit(2);
        }
    };
    let origin = origin_of(&target.web_url);
    let local = launch::is_local(&target.web_url);
    let explicit = target.explicit_token.is_some();
    let config = target.home.join("config.yaml");
    let port = hub_launcher::hub_port_from_url(&target.web_url)
        .unwrap_or_else(|| launch::read_port(&config));
    let store = TokenStore::default();

    let config_port = launch::read_port(&config);
    // The home's token only belongs to the hub described by its config.yaml. With an
    // explicit --url on another port it is another hub, so never reuse or copy it.
    let home_matches = local && (!target.explicit_url || port == config_port);
    let mut spawned = false;
    if home_matches && !hub_launcher::is_hub_up(port) {
        let exe = std::env::current_exe().unwrap_or_default();
        if let Some(cmd) = hub_launcher::resolve_hub_command(&config, &exe) {
            match hub_launcher::spawn_hub(&cmd, &target.home) {
                Ok(()) => spawned = true,
                Err(e) => eprintln!("potion-tauri: could not start the hub: {e}"),
            }
        }
    }
    // Home token for the home's own hub (read every launch, never copied); otherwise the
    // per-origin paired token. Only wait when we actually started the hub.
    let home_token = if home_matches {
        if spawned && !hub_launcher::is_hub_up(port) {
            hub_launcher::wait_hub_up(port, Duration::from_secs(20));
        }
        launch::read_token(&target.home)
    } else {
        None
    };
    let token = launch::pick_token(target.explicit_token.clone(), home_token, store.get(&origin));
    eprintln!(
        "potion-tauri: {} (token: {})",
        target.web_url,
        if token.is_some() { "yes" } else { "no" }
    );

    let state = TokenState::new(store, origin.clone(), token.clone());
    let boot_token = state.get();
    let script = bridge::script(&target.web_url, boot_token.as_deref(), bridge::caps(local));
    let bridge_script = script.clone();
    let web_url = target.web_url.clone();
    let boot_base = target.web_url.clone();
    let app_url: tauri::Url = launch::bootstrap_url(&web_url, boot_token.as_deref().unwrap_or(""), explicit)
        .expect("bootstrap url")
        .parse()
        .expect("bootstrap url");
    let allowed = tauri::Url::parse(&web_url)
        .expect("web url was validated")
        .origin();

    tauri::Builder::default()
        .manage(state)
        .manage(bridge::HubOrigin(origin))
        .manage(bridge::PresenceState::default())
        .invoke_handler(tauri::generate_handler![
            bridge::get_token,
            bridge::set_token,
            bridge::clear_token,
            bridge::set_presence
        ])
        .setup(move |app| {
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(app_url))
                .title("Potion")
                .inner_size(launch::WINDOW_WIDTH, launch::WINDOW_HEIGHT)
                .initialization_script(script.clone())
                .on_navigation(move |url| {
                    url.origin() == allowed
                        || url.scheme() == "tauri"
                        || url.host_str() == Some("tauri.localhost")
                })
                .on_page_load(move |window, payload| {
                    match payload.event() {
                        // Try before the page parses (so loadToken sees the bridge on reloads)…
                        tauri::webview::PageLoadEvent::Started => {
                            let _ = window.eval(bridge_script.clone());
                        }
                        // …and again at the end, after every navigation.
                        tauri::webview::PageLoadEvent::Finished => {
                            let _ = window.eval(bridge_script.clone());
                            let base = serde_json::to_string(&boot_base).unwrap_or_else(|_| "\"\"".into());
                            let tok = serde_json::to_string(boot_token.as_deref().unwrap_or(""))
                                .unwrap_or_else(|_| "\"\"".into());
                            let _ = window.eval(format!(
                                "if (window.__potionBoot) window.__potionBoot({base}, {tok});"
                            ));
                            let _ = window.eval(
                                "if (document.hasFocus()) window.dispatchEvent(new Event('focus'));",
                            );
                        }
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

fn origin_of(web_url: &str) -> String {
    tauri::Url::parse(web_url)
        .map(|u| u.origin().ascii_serialization())
        .unwrap_or_else(|_| web_url.trim_end_matches('/').to_string())
}

fn focused(event: &WindowEvent) -> Option<bool> {
    match event {
        WindowEvent::Focused(foreground) => Some(*foreground),
        _ => None,
    }
}
