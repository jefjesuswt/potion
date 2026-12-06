use gpui_kit::{
    px, size, AppContext, Bounds, TitlebarOptions, WindowBounds, WindowOptions,
};
use potion_gpui::client::transport::WsHubSocket;
use potion_gpui::client::ws::HubClient;
use potion_gpui::client::Backoff;
use potion_gpui::launch::{
    default_config_dir, discover_local_hub, parse_launch_args_or_exit, read_hub_port,
    resolve_potion_home,
};
use potion_gpui::services::hub_binary::hub_command as resolve_hub_command;
use potion_gpui::services::hub_launcher::{
    hub_port_from_url, is_hub_up, is_local_hub_url, read_hub_command, should_launch_hub, spawn_hub,
    wait_hub_up,
};
use potion_gpui::stores::{EndpointStore, FileEndpointStore, FileSeqStore};
use potion_gpui::theme::register_fonts;
use potion_gpui::ui::shell::ShellView;
use std::sync::Arc;
use std::time::Duration;

fn main() {
    let target = parse_launch_args_or_exit(std::env::args_os(), default_config_dir());
    #[cfg(feature = "control")]
    let control_socket = target.control_socket.clone();
    potion_gpui::i18n::load(&target.config_dir.join("lang"));
    potion_gpui::theme::pref::load(&target.config_dir.join("theme"));
    potion_gpui::theme::pref::load_reduce_motion(&target.config_dir.join("reduce-motion"));
    potion_gpui::ui::playful::mode::load(&target.config_dir.join("playful-mode"));
    potion_gpui::state::environment_pref::load(&target.config_dir.join("environment"));
    let endpoints = FileEndpointStore::new(target.config_dir.join("endpoint.json"));

    let is_explicit = target.explicit.is_some();
    if let Some(ep) = target.explicit {
        let _ = endpoints.save(&ep);
    } else if let Some(home) = target.discover_home.as_deref() {
        if let Some(ep) = discover_local_hub(Some(home)) {
            let _ = endpoints.save(&ep);
        }
    } else if endpoints.load().is_none() {
        if let Some(ep) = discover_local_hub(None) {
            let _ = endpoints.save(&ep);
        }
    }

    let potion_home = resolve_potion_home(target.discover_home.as_deref());
    let config_path = potion_home.join("config.yaml");
    let hub_command = resolve_hub_command(read_hub_command(&config_path));
    let mut initial_endpoint = endpoints.load();
    let launched_hub = {
        let endpoint_url = initial_endpoint.as_ref().map(|e| e.url.as_str());
        let port = endpoint_url
            .and_then(hub_port_from_url)
            .unwrap_or_else(|| read_hub_port(&config_path));
        let hub_up = endpoint_url.is_some_and(is_local_hub_url) && is_hub_up(port);
        if should_launch_hub(is_explicit, endpoint_url, hub_up, hub_command.as_deref()) {
            hub_command
                .as_deref()
                .is_some_and(|cmd| spawn_hub(cmd, &potion_home).is_ok())
        } else {
            false
        }
    };
    // First run: no endpoint until the hub we just started writes its token. Wait for it, then discover it.
    if launched_hub && initial_endpoint.is_none() && wait_hub_up(read_hub_port(&config_path), Duration::from_secs(20)) {
        if let Some(ep) = discover_local_hub(Some(&potion_home)) {
            let _ = endpoints.save(&ep);
            initial_endpoint = Some(ep);
        }
    }
    let seq_store = Arc::new(FileSeqStore::new(target.config_dir.join("last-seq")));
    let client = HubClient::new(
        Arc::new(WsHubSocket),
        initial_endpoint,
        seq_store,
        Backoff::default(),
        Duration::from_secs(30),
    );

    let ws_client = Arc::clone(&client);
    smol::spawn(async move {
        ws_client.run().await;
    })
    .detach();

    gpui_kit::application()
        .with_assets(potion_gpui::ui::icons::PotionAssets)
        .run(move |cx| {
            gpui_kit::init(cx);
            if potion_gpui::theme::pref::reduce_motion() {
                cx.set_reduce_motion(true);
            }
            register_fonts(cx);
            let bounds = Bounds::centered(None, size(px(1280.0), px(820.0)), cx);
            let options = WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                titlebar: Some(TitlebarOptions {
                    title: Some("Potion".into()),
                    ..Default::default()
                }),
                ..Default::default()
            };
            let ui_client = Arc::clone(&client);
            let ui_home = potion_home.clone();
            let ui_cmd = hub_command.clone();
            let (_window, _view) = gpui_kit::open_window(options, cx, move |window, cx| {
                cx.new(|cx| {
                    let mut view = ShellView::new(ui_client, window, cx);
                    view.configure_local_services(ui_home, ui_cmd, launched_hub, cx);
                    view
                })
            })
            .expect("Failed to open Potion window");

            #[cfg(feature = "control")]
            if let Some(socket_path) = control_socket {
                match potion_gpui::control::server::ControlServer::start(socket_path.clone()) {
                    Ok((server, rx)) => {
                        potion_gpui::control::handler::attach_control_loop(
                            rx,
                            _window,
                            Some(server),
                            cx,
                        );
                    }
                    Err(err) => {
                        eprintln!(
                            "Failed to start control socket at {}: {err}",
                            socket_path.display()
                        );
                    }
                }
            }
        });
}
