use super::memory::MemoryHost;
use super::inputs::{KnowledgeInputs, PairingInputs};
use super::settings_harness_test::SettingsData;
use super::settings::{render_settings_area, AppearanceHost, SettingsHost};
use super::settings_knowledge::KnowledgeHost;
use super::settings_pairing::PairingHost;
use super::settings_services::LocalServicesHost;
use crate::client::ConnectionState;
use crate::i18n::Lang;
use crate::protocol::memory::MemoryProposalDecision;
use crate::protocol::search::{SearchControlAction, SearchServiceState, SearchStatus};
use crate::state::app_state::{AppState, SettingsSection};
use crate::state::services_state::HubOp;
use crate::theme::pref::ThemePref;
use gpui_kit::test::TestWindowExt;
use gpui_kit::{
    point, px, size, AnyWindowHandle, AppContext, Bounds, Context, Entity, IntoElement, Render,
    TestAppContext, Window, WindowBounds, WindowOptions,
};

struct ServicesHarness {
    app: SettingsData,
    inputs: KnowledgeInputs,
    pairing: PairingInputs,
    hub_actions: Vec<&'static str>,
    search_actions: Vec<SearchControlAction>,
}

impl MemoryHost for ServicesHarness {
    fn on_run_reflect(&mut self, _: &mut Context<Self>) {}
    fn on_resolve_proposal(&mut self, _: String, _: MemoryProposalDecision, _: &mut Context<Self>) {}
}

impl AppearanceHost for ServicesHarness {
    fn on_set_theme(&mut self, _: ThemePref, _: &mut Context<Self>) {}
    fn on_set_language(&mut self, _: Lang, _: &mut Window, _: &mut Context<Self>) {}
}

impl SettingsHost for ServicesHarness {
    fn on_select_settings_section(&mut self, section: SettingsSection, cx: &mut Context<Self>) {
        self.app.section = section;
        cx.notify();
    }
    fn on_close_settings(&mut self, _: &mut Context<Self>) {}
    fn on_edit_persona_page(&mut self, _: String, _: &mut Context<Self>) {}
}

impl KnowledgeHost for ServicesHarness {
    fn knowledge_inputs(&self) -> &KnowledgeInputs {
        &self.inputs
    }
    fn on_save_user(&mut self, _: &mut Window, _: &mut Context<Self>) {}
    fn on_toggle_persona_memory(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
    fn on_save_persona_memory(&mut self, _: String, _: &mut Window, _: &mut Context<Self>) {}
}

impl crate::ui::settings_nodes::NodesHost for ServicesHarness {
    fn on_pair_node(&mut self, _: &mut Context<Self>) {}
    fn on_remove_node(&mut self, _: String, _: &mut Context<Self>) {}
}

impl PairingHost for ServicesHarness {
    fn pairing_inputs(&self) -> &PairingInputs {
        &self.pairing
    }
    fn pairing_token(&self) -> Option<String> {
        Some("tok_test_1234567890".into())
    }
    fn on_refresh_pairing(&mut self, _: &mut Context<Self>) {}
    fn on_pair(&mut self, _: &mut Window, _: &mut Context<Self>) {}
}

impl LocalServicesHost for ServicesHarness {
    fn on_check_update(&mut self, _: &mut Context<Self>) {
        self.hub_actions.push("check");
    }
    fn on_start_update(&mut self, _: &mut Context<Self>) {
        self.hub_actions.push("update");
    }
    fn on_start_hub(&mut self, _: &mut Context<Self>) {
        self.hub_actions.push("start");
    }
    fn on_stop_hub(&mut self, _: &mut Context<Self>) {
        self.hub_actions.push("stop");
    }
    fn on_restart_hub(&mut self, _: &mut Context<Self>) {
        self.hub_actions.push("restart");
    }
    fn on_control_search(&mut self, action: SearchControlAction, _: &mut Context<Self>) {
        self.search_actions.push(action);
    }
}

impl Render for ServicesHarness {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        render_settings_area(self, &self.app.page(), cx).into_any_element()
    }
}

fn open_hub_settings(
    cx: &mut TestAppContext,
    init_fn: impl FnOnce(&mut SettingsData),
) -> (AnyWindowHandle, Entity<ServicesHarness>) {
    cx.update(gpui_kit::init);
    let mut app = AppState::new(ConnectionState::Connected {
        hub_version: "0.11.0".into(),
        potion_version: None,
    });
    app.services.endpoint_url = Some("ws://127.0.0.1:7317/ws".into());
    app.services.hub_command = Some("bun /path/to/potion/hub/src/main.ts".into());
    let mut app = SettingsData::from(app);
    app.section = SettingsSection::Hub;
    init_fn(&mut app);
    cx.update(|cx| {
        let opts = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::new(
                point(px(0.0), px(0.0)),
                size(px(1280.0), px(1200.0)),
            ))),
            ..Default::default()
        };
        gpui_kit::open_window(opts, cx, move |window, cx| {
            cx.new(|cx| {
                let inputs = KnowledgeInputs::new(window, cx);
                let pairing = PairingInputs::new(window, cx);
                ServicesHarness {
                    app,
                    inputs,
                    pairing,
                    hub_actions: Vec::new(),
                    search_actions: Vec::new(),
                }
            })
        })
        .unwrap()
    })
}

fn visible_texts(win: &mut Window, cx: &mut gpui_kit::App) -> Vec<String> {
    win.render_frame(cx);
    gpui_kit::base::test_support::texts(win)
        .into_iter()
        .filter(|t| t.visible())
        .map(|t| t.text().to_string())
        .collect()
}

fn search_status(state: SearchServiceState) -> SearchStatus {
    SearchStatus {
        url: "http://127.0.0.1:8888".into(),
        state,
        autostart: true,
    }
}

/// Estado 1: Todo corriendo — Hub «Running · vX · :7317» + Restart/Stop, SearXNG «Running · url» + Restart/Stop.
#[gpui_kit::test]
fn state_1_all_running_shows_pills_metadata_and_controls(cx: &mut TestAppContext) {
    let (w, view) = open_hub_settings(cx, |app| {
        app.services.search = Some(search_status(SearchServiceState::Running));
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "LOCAL SERVICES"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "Hub"));
        assert!(t.iter().any(|s| s == "v0.11.0 · :7317"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "SearXNG"));
        assert!(t.iter().any(|s| s == "http://127.0.0.1:8888"), "texts: {t:?}");
        assert_eq!(t.iter().filter(|s| s.as_str() == "Running").count(), 2);

        assert_eq!(win.find("service_hub_restart").label(), Some("Restart"));
        assert_eq!(win.find("service_hub_stop").label(), Some("Stop"));
        assert!(win.try_find("service_hub_start").is_none());

        assert_eq!(win.find("service_search_restart").label(), Some("Restart"));
        assert_eq!(win.find("service_search_stop").label(), Some("Stop"));
        assert!(win.try_find("service_search_start").is_none());

        win.click("service_hub_restart", cx);
        win.click("service_hub_stop", cx);
        win.click("service_search_restart", cx);
        win.click("service_search_stop", cx);
    })
    .unwrap();

    view.read_with(cx, |v, _| {
        assert_eq!(v.hub_actions, vec!["restart", "stop"]);
        assert_eq!(
            v.search_actions,
            vec![SearchControlAction::Restart, SearchControlAction::Stop]
        );
    });
}

/// Estado 2: SearXNG parado — pastilla «Stopped» y botón «Start».
#[gpui_kit::test]
fn state_2_searxng_stopped_shows_stopped_pill_and_start_button(cx: &mut TestAppContext) {
    let (w, view) = open_hub_settings(cx, |app| {
        app.services.search = Some(search_status(SearchServiceState::Stopped));
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "Stopped"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "http://127.0.0.1:8888"), "texts: {t:?}");
        assert_eq!(win.find("service_search_start").label(), Some("Start"));
        assert!(win.try_find("service_search_stop").is_none());
        assert!(win.try_find("service_search_restart").is_none());

        win.click("service_search_start", cx);
    })
    .unwrap();

    view.read_with(cx, |v, _| {
        assert_eq!(v.search_actions, vec![SearchControlAction::Start]);
    });
}

/// Estado 3: Sin Podman o sin contenedor — «Not installed», sin botones, y la nota de Podman.
#[gpui_kit::test]
fn state_3_searxng_not_installed_shows_note_without_buttons(cx: &mut TestAppContext) {
    let (w, _) = open_hub_settings(cx, |app| {
        app.services.search = Some(search_status(SearchServiceState::NotInstalled));
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "Not installed"), "texts: {t:?}");
        assert!(
            t.iter()
                .any(|s| s == "Run SearXNG with Podman as `searxng`"),
            "texts: {t:?}"
        );
        assert!(win.try_find("service_search_start").is_none());
        assert!(win.try_find("service_search_stop").is_none());
        assert!(win.try_find("service_search_restart").is_none());
    })
    .unwrap();
}

/// Estado 4: Reiniciando el hub — pastilla «Restarting…», sin botones de control del hub.
#[gpui_kit::test]
fn state_4_restarting_hub_shows_restarting_pill(cx: &mut TestAppContext) {
    let (w, _) = open_hub_settings(cx, |app| {
        app.services.hub_op = Some(HubOp::Restarting);
        app.services.search = Some(search_status(SearchServiceState::Running));
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "Restarting…"), "texts: {t:?}");
        assert!(win.try_find("service_hub_start").is_none());
        assert!(win.try_find("service_hub_stop").is_none());
        assert!(win.try_find("service_hub_restart").is_none());
    })
    .unwrap();
}

/// Estado 5: Hub remoto — solo el estado, sin botones de control del hub (SearXNG sí se controla).
#[gpui_kit::test]
fn state_5_remote_hub_hides_hub_control_buttons(cx: &mut TestAppContext) {
    let (w, _) = open_hub_settings(cx, |app| {
        app.services.endpoint_url = Some("ws://100.64.0.5:7317/ws".into());
        app.services.search = Some(search_status(SearchServiceState::Running));
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "Running"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "v0.11.0 · :7317"), "texts: {t:?}");
        assert!(win.try_find("service_hub_start").is_none());
        assert!(win.try_find("service_hub_stop").is_none());
        assert!(win.try_find("service_hub_restart").is_none());
        // SearXNG runs on the hub, so remote clients still control it.
        assert_eq!(win.find("service_search_stop").label(), Some("Stop"));
        assert_eq!(win.find("service_search_restart").label(), Some("Restart"));
    })
    .unwrap();
}

/// Hub local parado con `hubCommand`: pastilla «Stopped» y botón «Start».
#[gpui_kit::test]
fn stopped_local_hub_with_command_offers_start_button(cx: &mut TestAppContext) {
    let (w, view) = open_hub_settings(cx, |app| {
        app.connection = ConnectionState::Disconnected {
            reason: "closed".into(),
            retry_in_ms: 5_000,
        };
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "Stopped"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == ":7317"), "texts: {t:?}");
        assert_eq!(win.find("service_hub_start").label(), Some("Start"));
        assert!(win.try_find("service_hub_stop").is_none());
        assert!(win.try_find("service_hub_restart").is_none());

        win.click("service_hub_start", cx);
    })
    .unwrap();

    view.read_with(cx, |v, _| {
        assert_eq!(v.hub_actions, vec!["start"]);
    });
}

/// Hub parado con último estado de SearXNG en caché: SearXNG muestra «Unknown» y sin botones.
#[gpui_kit::test]
fn disconnected_hub_shows_searxng_unknown_without_buttons_even_with_stale_status(cx: &mut TestAppContext) {
    let (w, _) = open_hub_settings(cx, |app| {
        app.connection = ConnectionState::Disconnected {
            reason: "closed".into(),
            retry_in_ms: 5_000,
        };
        app.services.search = Some(search_status(SearchServiceState::Running));
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "Unknown"), "texts: {t:?}");
        assert!(!t.iter().any(|s| s == "Running"), "stale Running must not appear: {t:?}");
        assert!(win.try_find("service_search_start").is_none());
        assert!(win.try_find("service_search_stop").is_none());
        assert!(win.try_find("service_search_restart").is_none());
    })
    .unwrap();
}

/// Hub row displays "Potion <potionVersion> · :<port>" and puts protocol in tooltip.
#[gpui_kit::test]
fn hub_row_shows_potion_version_with_protocol_tooltip(cx: &mut TestAppContext) {
    let (w, _) = open_hub_settings(cx, |app| {
        app.connection = ConnectionState::Connected {
            hub_version: "0.26.0".into(),
            potion_version: Some("0.1.0".into()),
        };
        app.services.endpoint_url = Some("ws://127.0.0.1:7418/ws".into());
        app.services.search = Some(search_status(SearchServiceState::Running));
        let (text, tip) = super::settings_services::hub_meta(&app.page());
        assert_eq!(text.as_deref(), Some("Potion 0.1.0 · :7418"));
        assert_eq!(tip.as_deref(), Some("Protocol v0.26.0"));
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "Potion 0.1.0 · :7418"), "texts: {t:?}");
    })
    .unwrap();
}

/// Pairing layout: QR sits on the left, URL / PIN / expiry / New PIN column on its right, manual form below.
#[gpui_kit::test]
fn pairing_places_qr_left_details_right_and_manual_form_below(cx: &mut TestAppContext) {
    use crate::protocol::workspace::PairingInfo;
    use super::settings_pairing::pairing_needs_refresh;

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;
    let info = PairingInfo {
        ws_url: "ws://100.88.12.5:7418/ws".into(),
        pin: "482913".into(),
        expires_at: now_ms + 300_000,
    };
    assert!(pairing_needs_refresh(None, now_ms));
    assert!(!pairing_needs_refresh(Some(&info), now_ms));
    assert!(pairing_needs_refresh(Some(&info), info.expires_at));

    let (w, _) = open_hub_settings(cx, |app| {
        app.pairing.info = Some(info);
    });

    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "482 913"), "texts: {t:?}");
        assert!(t.iter().any(|s| s == "ws://100.88.12.5:7418/ws"), "texts: {t:?}");

        let qr_b = win.find("pairing_qr").bounds();
        let info_b = win.find("pairing_info_col").bounds();
        let form_b = win.find("pairing_manual_form").bounds();

        assert!(
            qr_b.right() <= info_b.left() + px(1.0),
            "QR should be to the left of pairing details: qr={qr_b:?}, info={info_b:?}"
        );
        assert!(
            form_b.top() >= qr_b.bottom() && form_b.top() >= info_b.bottom(),
            "manual form should sit below QR and details: qr={qr_b:?}, info={info_b:?}, form={form_b:?}"
        );
    })
    .unwrap();
}

fn deploy_info(raw: serde_json::Value) -> crate::protocol::deploy::DeployInfo {
    let example = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../protocol/examples/deploy-status.json")).unwrap();
    let mut v: serde_json::Value = serde_json::from_str(&example).unwrap();
    for (k, val) in raw.as_object().unwrap() {
        v[k] = val.clone();
    }
    serde_json::from_value(v).unwrap()
}

#[gpui_kit::test]
fn version_row_offers_update_when_main_is_ahead_and_check_when_up_to_date(cx: &mut TestAppContext) {
    // 2 · main ahead: «Update» sends deploy.start.
    let (w, view) = open_hub_settings(cx, |app| app.services.deploy = Some(deploy_info(serde_json::json!({ "status": null }))));
    cx.update_window(w, |_, win, cx| {
        let t = visible_texts(win, cx);
        assert!(t.iter().any(|s| s == "0.2.0 · 77edd7f") && t.iter().any(|s| s == "3 new changes on main (a1b2c3d)"), "{t:?}");
        assert!(win.try_find("settings_version").is_some());
        win.click("update_start", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert_eq!(v.hub_actions, vec!["update"]));

    // 1 · up to date: «Check».
    let (w, view) = open_hub_settings(cx, |app| app.services.deploy = Some(deploy_info(serde_json::json!({ "behind": 0, "status": null }))));
    cx.update_window(w, |_, win, cx| {
        assert!(visible_texts(win, cx).iter().any(|s| s == "Up to date"));
        win.click("update_check", cx);
    })
    .unwrap();
    view.read_with(cx, |v, _| assert_eq!(v.hub_actions, vec!["check"]));

    // 7 · failed: red error, the hub keeps its version.
    let failed = serde_json::json!({ "status": { "state": "failed", "step": "gates", "error": "2 tests failed", "startedAt": 1 } });
    let (w, _) = open_hub_settings(cx, |app| app.services.deploy = Some(deploy_info(failed)));
    cx.update_window(w, |_, win, cx| {
        assert!(visible_texts(win, cx).iter().any(|s| s == "Update failed at gates: 2 tests failed"));
        assert!(win.try_find("update_error").is_some());
    })
    .unwrap();
}
