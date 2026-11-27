use gpui_kit::{
    px, size, AppContext, Bounds, TitlebarOptions, WindowBounds, WindowOptions,
};
use potion_gpui::client::transport::WsHubSocket;
use potion_gpui::client::ws::HubClient;
use potion_gpui::client::Backoff;
use potion_gpui::launch::{default_config_dir, discover_local_hub, parse_launch_args};
use potion_gpui::stores::{EndpointStore, FileEndpointStore, FileSeqStore};
use potion_gpui::theme::register_fonts;
use potion_gpui::ui::shell::ShellView;
use std::sync::Arc;
use std::time::Duration;

fn main() {
    let target = parse_launch_args(std::env::args_os(), default_config_dir());
    potion_gpui::i18n::load(&target.config_dir.join("lang"));
    potion_gpui::theme::pref::load(&target.config_dir.join("theme"));
    let endpoints = FileEndpointStore::new(target.config_dir.join("endpoint.json"));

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

    let initial_endpoint = endpoints.load();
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
            gpui_kit::open_window(options, cx, move |window, cx| {
                cx.new(|cx| ShellView::new(ui_client, window, cx))
            })
            .expect("Failed to open Potion window");
        });
}
