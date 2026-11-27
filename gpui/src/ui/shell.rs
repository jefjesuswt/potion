use crate::i18n::{fill, tr};
use crate::client::ws::HubClient;
use crate::client::ConnectionState;
use crate::protocol::models::NoticeLevel;
use crate::protocol::requests::SessionsListPayload;
use crate::state::app_state::{AppRoute, AppState};
use crate::state::panel_state::RightPanelTab;
use crate::theme::theme_colors;
use crate::ui::board::render_board_area;
use crate::ui::chat::composer::ComposerState;
use crate::ui::chat::render_chat_area;
use crate::ui::debates::{render_debate_area, DebateDraftState};
use crate::ui::panel::render_right_panel;
use crate::ui::phase4_inputs::Phase4Inputs;
use crate::ui::icons::icon;
use crate::ui::phase4_layout::pill_button;
use crate::ui::panel::agent::AgentOverview;
use crate::ui::plan::PlanInputs;
use crate::ui::sidebar::{render_sidebar, SidebarHost};
use crate::ui::sidebar_state::SidebarUi;
use gpui_kit::component::button::Button;
use gpui_kit::component::input::InputState;
use gpui_kit::component::notification::Notification;
use gpui_kit::component::resizable::{h_resizable, resizable_panel};
use gpui_kit::component::WindowExt;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, AppContext, Context, Entity, FocusHandle, IntoElement, ParentElement, Render, Styled,
    Subscription, Window,
};
use std::sync::Arc;

/// Main application view (Phase 2): resizable 3-pane layout + connection status & presence.
pub struct ShellView {
    pub client: Arc<HubClient>,
    pub state: AppState,
    pub composer: ComposerState,
    pub debate_draft: DebateDraftState,
    pub board_title_input: Entity<InputState>,
    pub board_comment_input: Entity<InputState>,
    pub phase4_inputs: Phase4Inputs,
    pub plan_inputs: PlanInputs,
    pub sidebar: SidebarUi,
    pub terminal_focus: FocusHandle,
    pub question_inputs: crate::ui::chat::question_inputs::QuestionInputs,
    pub browser_ui: crate::ui::shell_browser_actions::BrowserUi,
    _activation_sub: Subscription,
    _appearance_sub: Subscription,
}

impl ShellView {
    pub fn new(client: Arc<HubClient>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let initial = client.state();
        let activation_sub = cx.observe_window_activation(window, |this, window, _cx| {
            this.client.set_foreground(window.is_window_active());
        });

        let state_rx = client.state_rx.clone();
        cx.spawn(async move |this, cx| {
            while let Ok(next) = state_rx.recv().await {
                let is_connected = matches!(next, ConnectionState::Connected { .. });
                let updated = this.update(cx, |view, cx| {
                    view.state.connection = next;
                    if is_connected {
                        view.refresh_on_connect(cx);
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
                    let eff = view.state.apply_hub_message(msg);
                    view.load_missing_plan_texts(cx);
                    if new_artifact {
                        view.load_thumbnails(cx);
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
        let debate_draft = DebateDraftState::new(window, cx);
        let board_title_input = cx.new(|cx| InputState::new(window, cx).placeholder(tr("Card title…")));
        let board_comment_input = cx.new(|cx| InputState::new(window, cx).placeholder(tr("Add a comment…")));
        let phase4_inputs = Phase4Inputs::new(window, cx);
        let plan_inputs = PlanInputs::new(window, cx);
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
            debate_draft,
            board_title_input,
            board_comment_input,
            phase4_inputs,
            plan_inputs,
            sidebar: SidebarUi::new(window, cx),
            terminal_focus: cx.focus_handle(),
            question_inputs: Default::default(),
            browser_ui: crate::ui::shell_browser_actions::BrowserUi::new(window, cx),
            _activation_sub: activation_sub,
            _appearance_sub: appearance_sub,
        };
        view.state.dark_mode = crate::theme::pref::current().is_dark(window.appearance());
        crate::theme::apply_component_theme(view.state.dark_mode, cx);
        if matches!(initial, ConnectionState::Connected { .. }) {
            view.refresh_on_connect(cx);
        }
        view
    }

    fn status_text(&self) -> String {
        match &self.state.connection {
            ConnectionState::NotPaired => tr("No hub paired").to_string(),
            ConnectionState::Connecting { attempt } => fill(tr("Connecting to the hub (attempt {})…"), &[&attempt.to_string()]),
            ConnectionState::Connected { hub_version } => fill(tr("Connected (hub v{})"), &[hub_version]),
            ConnectionState::Disconnected { reason, retry_in_ms } => {
                fill(tr("Can't reach the hub: {} (retrying in {} s)"), &[reason, &(retry_in_ms / 1000).to_string()])
            }
            ConnectionState::Unauthorized => tr("Token rejected (unauthorized). Check the pairing.").to_string(),
        }
    }
}

impl Render for ShellView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.question_inputs.ensure(&self.state.questions, window, cx);
        self.sync_browser(window, cx);
        let c = theme_colors(self.state.dark_mode);
        let is_disconnected = matches!(self.state.connection, ConnectionState::Disconnected { .. });
        let retry_client = Arc::clone(&self.client);
        let active_dir = self.state.active_session().map(|s| s.project_dir.clone());
        let panel_open = self.state.panel.tab != RightPanelTab::Closed;

        let main_pane = match self.state.route.clone() {
            AppRoute::Chat { session_id: None, persona_id: None } => {
                let dark = self.state.dark_mode;
                div()
                    .size_full()
                    .flex()
                    .flex_col()
                    .items_center()
                    .justify_center()
                    .gap(px(14.0))
                    .child(div().text_base().text_color(c.muted).child(tr("Pick a persona to start a chat or open a debate.")))
                    .child(
                        pill_button("home_new_debate", tr("New debate"), false, dark)
                            .on_click(cx.listener(|v, _, _, cx| SidebarHost::on_new_debate(v, cx))),
                    )
                    .into_any_element()
            }
            AppRoute::Chat { .. } => {
                let session = self.state.active_session();
                let persona = self.state.active_persona();
                let transcript = session.and_then(|s| self.state.transcripts.get(&s.id));
                let perms: Vec<_> = match session {
                    Some(s) => self
                        .state
                        .permissions
                        .iter()
                        .filter(|p| p.session_id == s.id)
                        .cloned()
                        .collect(),
                    None => Vec::new(),
                };
                let questions = match session {
                    Some(s) => crate::ui::chat::questions::question_cards(&self.state.questions, &self.question_inputs, &s.id, persona, self.state.dark_mode, cx),
                    None => Default::default(),
                };
                render_chat_area(
                    self,
                    session,
                    persona,
                    transcript,
                    &perms,
                    session.and_then(|s| self.state.plans.for_session(&s.id)),
                    questions,
                    &self.state.models,
                    self.state.dark_mode,
                    cx,
                )
                .into_any_element()
            }
            AppRoute::Debate { .. } => render_debate_area(
                self,
                self.state.active_debate(),
                &self.state.personas,
                self.state.dark_mode,
                matches!(self.state.connection, ConnectionState::Connected { .. }),
                cx,
            )
            .into_any_element(),
            AppRoute::Board => render_board_area(
                self,
                &self.state.board,
                &self.state.personas,
                &self.state.sessions,
                self.state.dark_mode,
                cx,
            )
            .into_any_element(),
            AppRoute::Artifacts => {
                let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
                crate::ui::artifacts::render_artifacts_area(&self.state, now, cx).into_any_element()
            }
            AppRoute::ArtifactView { project_dir, name } => {
                crate::ui::artifacts::render_artifact_view(self, &self.state, &project_dir, &name, cx).into_any_element()
            }
            AppRoute::Personas | AppRoute::Routines | AppRoute::Memory | AppRoute::Permissions | AppRoute::Settings => {
                self.render_phase4_route(cx)
            }
        };

        let offline = is_disconnected || matches!(self.state.connection, ConnectionState::Connecting { attempt } if attempt > 1);
        let center_column = div()
            .size_full()
            .flex()
            .flex_col()
            .when(offline, |this| {
                this.child(
                    div().px(px(16.0)).pt(px(12.0)).flex().justify_center().child(
                        div()
                            .w_full()
                            .max_w(px(720.0))
                            .flex()
                            .items_center()
                            .gap(px(10.0))
                            .pl(px(14.0))
                            .pr(px(8.0))
                            .py(px(8.0))
                            .rounded(px(16.0))
                            .bg(c.err_bg)
                            .text_sm()
                            .text_color(c.err)
                            .child(icon("wifi-off", 18.0, c.err))
                            .child(div().flex_1().child(self.status_text()))
                            .child(
                                Button::new("retry_now")
                                    .label(tr("Retry now"))
                                    .rounded(px(999.0))
                                    .on_click(cx.listener(move |_, _, _, _| retry_client.retry_now())),
                            ),
                    ),
                )
            })
            .child(main_pane);

        // The navbar spans the chat and the right panel, so its icons switch the panel without
        // moving it: sidebar | navbar over (main | right panel).
        let navbar = matches!(self.state.route, AppRoute::Chat { .. })
            .then(|| (self.state.active_session(), self.state.active_persona()))
            .filter(|(s, p)| s.is_some() || p.is_some())
            .map(|(s, p)| crate::ui::chat::header::render_chat_header(self, s, p, self.state.dark_mode, cx).into_any_element());
        let panel_open = panel_open && navbar.is_some();

        let mut content = h_resizable("content_split").child(resizable_panel().child(center_column));
        if panel_open {
            let session = self.state.active_session();
            let agent = AgentOverview {
                session,
                persona: self.state.active_persona(),
                models: &self.state.models,
                context_tokens: session.and_then(|s| self.state.transcripts.get(&s.id)).map_or(0, |t| t.context_tokens()),
                plans: &self.state.plans,
                changes: self.state.panel.changes.as_ref(),
                running_tasks: self.state.panel.tasks.iter().filter(|t| session.is_some_and(|s| s.id == t.session_id) && t.status == crate::protocol::terminal::TaskStatus::Running).count(),
            };
            content = content.child(
                resizable_panel()
                    .size(px(400.0))
                    .size_range(px(280.0)..px(680.0))
                    .child(render_right_panel(
                        self,
                        &self.state.panel,
                        &agent,
                        active_dir.as_deref(),
                        self.state.dark_mode,
                        cx,
                    )),
            );
        }

        let split = h_resizable("main_split")
            .child(
                resizable_panel()
                    .size(px(300.0))
                    .size_range(px(240.0)..px(320.0))
                    .child(render_sidebar(self, &self.state, self.status_text(), cx)),
            )
            .child(resizable_panel().child(div().size_full().flex().flex_col().children(navbar).child(div().flex_1().min_h_0().child(content))));

        div().size_full().font_family(crate::theme::FONT_UI).bg(c.bg).text_color(c.fg).child(split)
    }
}
