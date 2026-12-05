use crate::client::ws::HubClient;
use crate::client::ConnectionState;
use crate::i18n::{fill, tr};
use crate::protocol::models::NoticeLevel;
use crate::protocol::requests::SessionsListPayload;
use crate::state::app_state::AppState;
use crate::state::services_state::HubOp;
use crate::client::board_api::HubBoardApi;
use crate::ui::board::view::BoardView;
use crate::ui::sessions::loose_view::LooseSessionsView;
use crate::ui::chat::composer::ComposerState;
use crate::ui::chat::stick_to_bottom::StickToBottom;
use crate::ui::debates_view::DebatesView;
use crate::ui::settings_view::SettingsView;
use crate::ui::personas_view::PersonasView;
use crate::ui::routines_view::RoutinesView;
use crate::ui::plan::view::PlanView;
use crate::ui::sidebar_state::SidebarUi;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::WindowExt;
use gpui_kit::{AppContext, Context, Entity, FocusHandle, Subscription, Window};
use std::sync::Arc;

/// Main application view (Phase 2): resizable 3-pane layout + connection status & presence.
pub struct ShellView {
    pub client: Arc<HubClient>,
    pub state: AppState,
    pub composer: ComposerState,
    pub chat_scroll: StickToBottom,
    /// The Debates feature: the new-debate form, steering and the outcome editor.
    pub debates: Entity<DebatesView>,
    /// The Board feature: owns its cards, inputs and handlers.
    pub board: Entity<BoardView>,
    /// Loose sessions (no persona): list, read-only history and runtimes.
    pub loose: Entity<LooseSessionsView>,
    /// The Personas page: the persona editor and its evals.
    pub personas: Entity<PersonasView>,
    /// The Routines feature: owns its routines, editor inputs and handlers.
    pub routines: Entity<RoutinesView>,
    /// The Settings overlay: Knowledge, pairing and appearance.
    pub settings: Entity<SettingsView>,
    /// Plan review: the plans, the open document and its inputs.
    pub plan: Entity<PlanView>,
    pub sidebar: SidebarUi,
    pub terminal_focus: FocusHandle,
    pub question_inputs: crate::ui::chat::question_inputs::QuestionInputs,
    pub expanded_tools: std::collections::HashSet<String>,
    pub browser_ui: crate::ui::shell_browser_actions::BrowserUi,
    last_lang: crate::i18n::Lang,
    _activation_sub: Subscription,
    _appearance_sub: Subscription,
    _board_sub: Subscription,
    _settings_sub: Subscription,
    _personas_sub: Subscription,
    _loose_sub: Subscription,
    _debates_sub: Subscription,
    /// Redraws when a reaction of the playful mode appears or goes.
    _reactions_sub: Subscription,
}

impl ShellView {
    pub fn new(client: Arc<HubClient>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let initial = client.state();
        let activation_sub = cx.observe_window_activation(window, |this, window, cx| {
            let active = window.is_window_active();
            this.client.set_foreground(active);
            if active {
                this.refresh_personas(cx);
            }
        });

        let state_rx = client.state_rx.clone();
        cx.spawn(async move |this, cx| {
            while let Ok(next) = state_rx.recv().await {
                let is_connected = matches!(next, ConnectionState::Connected { .. });
                let is_disconnected = matches!(next, ConnectionState::Disconnected { .. });
                let updated = this.update(cx, |view, cx| {
                    view.state.connection = next;
                    if is_connected {
                        view.state.services.hub_op = None;
                        view.state.services.error = None;
                        view.refresh_on_connect(cx);
                        if view.state.services.deploy.is_some() {
                            view.refresh_deploy(false, cx); // back after an update: show the new commit
                        }
                    } else {
                        view.state.services.search = None;
                        view.state.services.search_busy = false;
                        // Never keep a PIN from a previous hub instance across disconnects/restarts.
                        view.settings.update(cx, |s, _| s.forget_pairing());
                        if is_disconnected && view.state.services.hub_op == Some(HubOp::Stopping) {
                            view.state.services.hub_op = None;
                        }
                    }
                    cx.notify();
                });
                if updated.is_err() {
                    break;
                }
            }
        })
        .detach();

        let msg_rx = client.messages_rx.clone();
        cx.spawn_in(window, async move |this, cx| {
            while let Ok(msg) = msg_rx.recv().await {
                let res = this.update_in(cx, |view, window, cx| {
                    // A new artifact version also needs a new preview in the gallery.
                    let new_artifact = matches!(msg, crate::protocol::HubMessage::ArtifactChanged(_));
                    view.fan_out_to_features(&msg, cx);
                    let eff = view.state.apply_hub_message(msg);
                    if new_artifact {
                        view.load_thumbnails(cx);
                    }
                    if let Some(sid) = eff.refresh_changes_for {
                        view.load_session_changes(sid, cx);
                    }
                    if eff.refresh_sessions {
                        let client = Arc::clone(&view.client);
                        cx.spawn(async move |this, cx| {
                            if let Ok(list) = client
                                .call::<_, Vec<crate::protocol::models::SessionSummary>>(
                                    "sessions.list",
                                    &SessionsListPayload::default(),
                                )
                                .await
                            {
                                let _ = this.update(cx, |v, cx| {
                                    v.state.set_sessions(list);
                                    cx.notify();
                                });
                            }
                        })
                        .detach();
                    }
                    if let Some((lvl, text)) = eff.notice {
                        let note = match lvl {
                            NoticeLevel::Info => Notification::info(text),
                            NoticeLevel::Warning => Notification::warning(text),
                            NoticeLevel::Error => Notification::error(text),
                        };
                        window.push_notification(note, cx);
                    }
                    cx.notify();
                });
                if res.is_err() {
                    break;
                }
            }
        })
        .detach();

        let composer = ComposerState::new(window, cx);
        let debates_api = std::rc::Rc::new(crate::client::debates_api::HubDebatesApi(Arc::clone(&client)));
        let debates = cx.new(|cx| DebatesView::new(debates_api, window, cx));
        let debates_sub = cx.subscribe(&debates, |v, _, event, cx| v.on_debate_event(event, cx));
        let board_api = std::rc::Rc::new(HubBoardApi(Arc::clone(&client)));
        let board = cx.new(|cx| BoardView::new(board_api, window, cx));
        let routines_api = std::rc::Rc::new(crate::client::routines_api::HubRoutinesApi(Arc::clone(&client)));
        let routines = cx.new(|cx| RoutinesView::new(routines_api, window, cx));
        let loose_api = std::rc::Rc::new(crate::client::loose_api::HubLooseApi(Arc::clone(&client)));
        let loose = cx.new(|_| LooseSessionsView::new(loose_api));
        let loose_sub = cx.subscribe(&loose, |v, _, event, cx| v.on_loose_event(event, cx));
        let persona_api = std::rc::Rc::new(crate::client::persona_api::HubPersonaApi(Arc::clone(&client)));
        let personas = cx.new(|cx| PersonasView::new(persona_api.clone(), window, cx));
        let personas_sub = cx.subscribe(&personas, |v, _, event, cx| v.on_persona_event(event, cx));
        let settings_api = std::rc::Rc::new(crate::client::settings_api::HubSettingsApi(Arc::clone(&client)));
        let settings = cx.new(|cx| SettingsView::new(settings_api, persona_api, window, cx));
        let settings_sub = cx.subscribe(&settings, |v, _, event, cx| v.on_settings_event(event, cx));
        let board_sub = cx.subscribe(&board, |v, _, event, cx| v.on_board_event(event, cx));
        let plan_api = std::rc::Rc::new(crate::client::plan_api::HubPlanApi(Arc::clone(&client)));
        let plan = cx.new(|cx| PlanView::new(plan_api, window, cx));
        // "System" theme: follow the OS while the app runs.
        let appearance_sub = cx.observe_window_appearance(window, |v, window, cx| {
            let dark = crate::theme::pref::current().is_dark(window.appearance());
            if dark != v.state.dark_mode {
                v.state.dark_mode = dark;
                crate::theme::apply_component_theme(dark, cx);
                cx.notify();
            }
        });
        let mut view = Self {
            client,
            state: AppState::new(initial.clone()),
            composer,
            chat_scroll: StickToBottom::default(),
            debates,
            board,
            loose,
            personas,
            routines,
            settings,
            plan,
            sidebar: SidebarUi::new(window, cx),
            terminal_focus: cx.focus_handle(),
            question_inputs: Default::default(),
            expanded_tools: Default::default(),
            browser_ui: crate::ui::shell_browser_actions::BrowserUi::new(window, cx),
            last_lang: crate::i18n::lang(),
            _activation_sub: activation_sub,
            _appearance_sub: appearance_sub,
            _board_sub: board_sub,
            _settings_sub: settings_sub,
            _personas_sub: personas_sub,
            _loose_sub: loose_sub,
            _debates_sub: debates_sub,
            _reactions_sub: {
                cx.default_global::<crate::ui::playful::ReactionBus>();
                cx.observe_global::<crate::ui::playful::ReactionBus>(|_, cx| cx.notify())
            },
        };
        view.state.services.endpoint_url = view.client.current_endpoint().map(|e| e.url);
        view.state.dark_mode = crate::theme::pref::current().is_dark(window.appearance());
        crate::theme::apply_component_theme(view.state.dark_mode, cx);
        if matches!(initial, ConnectionState::Connected { .. }) {
            view.refresh_on_connect(cx);
        }
        view
    }

    pub fn sync_language_placeholders(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let current = crate::i18n::lang();
        if self.last_lang == current {
            return;
        }
        self.last_lang = current;
        crate::ui::kit::relocalize_placeholders(window, cx);
    }

    pub fn configure_local_services(
        &mut self,
        potion_home: std::path::PathBuf,
        hub_command: Option<String>,
        starting_hub: bool,
        cx: &mut Context<Self>,
    ) {
        self.state.services.potion_home = Some(potion_home);
        self.state.services.hub_command = hub_command;
        if starting_hub && !matches!(self.state.connection, ConnectionState::Connected { .. }) {
            self.state.services.hub_op = Some(HubOp::Starting);
            let client = Arc::clone(&self.client);
            let port = self.local_hub_port(&self.local_hub_home());
            cx.spawn(async move |this, cx| {
                // Reconnect as soon as the hub listens, not when the backoff says so.
                let up = smol::unblock(move || {
                    crate::services::hub_launcher::wait_hub_up(port, std::time::Duration::from_secs(20))
                })
                .await;
                if up && !matches!(client.state(), ConnectionState::Connected { .. }) {
                    client.retry_now();
                }
                let _ = this.update(cx, |view, cx| {
                    if view.state.services.hub_op == Some(HubOp::Starting) {
                        view.state.services.hub_op = None;
                        cx.notify();
                    }
                });
            })
            .detach();
        }
        cx.notify();
    }

    pub(crate) fn status_text(&self) -> String {
        if matches!(self.state.services.hub_op, Some(HubOp::Starting))
            && !matches!(self.state.connection, ConnectionState::Connected { .. })
        {
            return tr("Starting the hub…").to_string();
        }
        match &self.state.connection {
            ConnectionState::NotPaired => tr("No hub paired").to_string(),
            ConnectionState::Connecting { attempt } => fill(tr("Connecting to the hub (attempt {})…"), &[&attempt.to_string()]),
            ConnectionState::Connected { hub_version, .. } => fill(tr("Connected (hub v{})"), &[hub_version]),
            ConnectionState::Disconnected { reason, retry_in_ms } => {
                fill(tr("Can't reach the hub: {} (retrying in {} s)"), &[reason, &(retry_in_ms / 1000).to_string()])
            }
            ConnectionState::Unauthorized => tr("Token rejected (unauthorized). Check the pairing.").to_string(),
        }
    }
}
