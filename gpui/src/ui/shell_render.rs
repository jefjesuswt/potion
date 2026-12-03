//! Shell layout rendering: route dispatch, offline banner, navbar, resizable right panel and settings modal.
use crate::client::ConnectionState;
use crate::i18n::tr;
use crate::state::app_state::AppRoute;
use crate::state::panel_state::RightPanelTab;
use crate::state::services_state::HubOp;
use crate::theme::theme_colors;
use crate::ui::board::render_board_area;
use crate::ui::chat::render_chat_area;
use crate::ui::debates::render_debate_area;
use crate::ui::kit::{banner, empty_state, pill_button, PillVariant, Tone};
use crate::ui::panel::agent::AgentOverview;
use crate::ui::panel::render_right_panel;
use crate::ui::shell::ShellView;
use crate::ui::sidebar::{render_sidebar, SidebarHost};
use gpui_kit::component::label::Label;
use gpui_kit::component::resizable::{h_resizable, resizable_panel};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{div, px, Context, IntoElement, ParentElement, Render, Styled, Window};
use std::sync::Arc;

impl Render for ShellView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.question_inputs.ensure(&self.state.questions, window, cx);
        self.sync_language_placeholders(window, cx);
        self.sync_browser(window, cx);
        let c = theme_colors(self.state.dark_mode);
        let is_disconnected = matches!(self.state.connection, ConnectionState::Disconnected { .. });
        let retry_client = Arc::clone(&self.client);
        let active_dir = self.state.active_session().map(|s| s.project_dir.clone());
        let panel_open = self.state.panel.tab != RightPanelTab::Closed;

        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as i64);
        let active_activity = self.state.active_session().map(|s| self.state.session_activity(s, now_ms));
        let main_pane = match self.state.nav.route().clone() {
            AppRoute::Chat { session_id: None, persona_id: None } => {
                empty_state("home_empty", None, tr("Pick a persona to start a chat or open a debate."), c)
                    .gap(px(14.0))
                    .child(
                        pill_button("home_new_debate", tr("New debate"), PillVariant::Ghost)
                            .px(px(16.0))
                            .on_click(cx.listener(|v, _, _, cx| SidebarHost::on_navigate(v, AppRoute::Debate { debate_id: None }, cx))),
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
                    Some(s) => crate::ui::chat::questions::question_cards(
                        &self.state.questions,
                        &self.question_inputs,
                        &s.id,
                        persona,
                        self.state.dark_mode,
                        cx,
                    ),
                    None => Default::default(),
                };
                let recent = self.state.recent_folders();
                let new_chat = crate::ui::chat::new_chat::NewChatDraft {
                    project_dir: self.state.nav.draft_project_dir(),
                    settings: self.state.nav.draft_settings(),
                    recent_folders: &recent,
                };
                let content_key = crate::ui::chat::stick_to_bottom::FeedContentKey::from_feed(
                    transcript,
                    perms.len(),
                    questions.pending.len(),
                );
                self.chat_scroll.sync(session.map(|s| s.id.as_str()), content_key);
                let panel_w = if panel_open { 400.0 } else { 0.0 };
                let footer_width = (f32::from(window.viewport_size().width) - 300.0 - panel_w - 48.0)
                    .clamp(240.0, crate::ui::kit::READING_WIDTH);
                render_chat_area(
                    self,
                    session,
                    persona,
                    transcript,
                    active_activity,
                    &perms,
                    session.and_then(|s| self.state.plans.for_session(&s.id)),
                    questions,
                    new_chat,
                    self.state.panel.changes.as_ref(),
                    footer_width,
                    &self.state.models,
                    self.state.dark_mode,
                    cx,
                )
                .into_any_element()
            }
            AppRoute::Debate { .. } => {
                let recent = self.state.recent_folders();
                let folder_draft = crate::ui::chat::new_chat::NewChatDraft {
                    project_dir: self.state.nav.draft_project_dir(),
                    settings: None,
                    recent_folders: &recent,
                };
                render_debate_area(
                    self,
                    self.state.active_debate(),
                    &self.state.personas,
                    &folder_draft,
                    self.state.dark_mode,
                    matches!(self.state.connection, ConnectionState::Connected { .. }),
                    cx,
                )
                .into_any_element()
            }
            AppRoute::LooseSessions
            | AppRoute::LooseSessionRead
            | AppRoute::NewLooseSession { .. } => self.render_loose_route(window, cx),
            AppRoute::Board => {
                let board_width = (f32::from(window.viewport_size().width) - 300.0).max(320.0);
                render_board_area(
                    self,
                    &self.state.board,
                    &self.state.personas,
                    &self.state.sessions,
                    &self.state.permissions,
                    &self.state.questions,
                    board_width,
                    self.state.dark_mode,
                    cx,
                )
                .into_any_element()
            }
            AppRoute::Artifacts => {
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map_or(0, |d| d.as_millis() as i64);
                crate::ui::artifacts::render_artifacts_area(&self.state, now, cx).into_any_element()
            }
            AppRoute::ArtifactView { project_dir, name } => {
                crate::ui::artifacts::render_artifact_view(self, &self.state, &project_dir, &name, cx)
                    .into_any_element()
            }
            AppRoute::Personas | AppRoute::Routines | AppRoute::Permissions => {
                self.render_phase4_route(cx)
            }
        };

        let starting_hub = matches!(self.state.services.hub_op, Some(HubOp::Starting))
            && !matches!(self.state.connection, ConnectionState::Connected { .. });
        let offline = !starting_hub
            && (is_disconnected
                || matches!(self.state.connection, ConnectionState::Connecting { attempt } if attempt > 1));
        let not_paired = !starting_hub && matches!(self.state.connection, ConnectionState::NotPaired);
        let unauthorized = matches!(self.state.connection, ConnectionState::Unauthorized);
        let center_column = div()
            .size_full()
            .flex()
            .flex_col()
            .when(starting_hub, |this| {
                this.child(
                    div().px(px(16.0)).pt(px(12.0)).flex().justify_center().child(
                        banner(Tone::Info, "plug", Label::new(tr("Starting the hub…")), c)
                            .max_w(px(720.0)),
                    ),
                )
            })
            // The connection state lives here, over the content, never in the sidebar footer.
            .when(offline || not_paired || unauthorized, |this| {
                let (tone, glyph) = if not_paired { (Tone::Info, "plug") } else { (Tone::Err, "wifi-off") };
                let text = Label::new(self.status_text()).id("connection_status");
                this.child(
                    div().px(px(16.0)).pt(px(12.0)).flex().justify_center().child(
                        banner(tone, glyph, text, c).max_w(px(720.0)).children(offline.then(|| {
                            pill_button("retry_now", tr("Retry now"), PillVariant::Plain)
                                .on_click(cx.listener(move |_, _, _, _| retry_client.retry_now()))
                        })),
                    ),
                )
            })
            .child(main_pane);

        // The navbar spans the chat and the right panel, so its icons switch the panel without
        // moving it: sidebar | navbar over (main | right panel).
        let navbar = matches!(*self.state.nav.route(), AppRoute::Chat { .. })
            .then(|| (self.state.active_session(), self.state.active_persona()))
            .filter(|(s, p)| s.is_some() || p.is_some())
            .map(|(s, p)| {
                let mstate = active_activity.map_or(crate::ui::mascot::MascotState::Idle, crate::ui::mascot::MascotState::from_activity);
                crate::ui::chat::header::render_chat_header(self, s, p, mstate, self.state.dark_mode, cx)
                    .into_any_element()
            });
        let panel_open = panel_open && navbar.is_some();

        let mut content = h_resizable("content_split").child(resizable_panel().child(center_column));
        if panel_open {
            let session = self.state.active_session();
            let agent = AgentOverview {
                session,
                persona: self.state.active_persona(),
                models: &self.state.models,
                context_tokens: session
                    .and_then(|s| self.state.transcripts.get(&s.id))
                    .map_or(0, |t| t.context_tokens()),
                plans: &self.state.plans,
                changes: self.state.panel.changes.as_ref(),
                running_tasks: self
                    .state
                    .panel
                    .tasks
                    .iter()
                    .filter(|t| {
                        session.is_some_and(|s| s.id == t.session_id)
                            && t.status == crate::protocol::terminal::TaskStatus::Running
                    })
                    .count(),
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
                    .child(render_sidebar(self, &self.state, cx)),
            )
            .child(resizable_panel().child(
                div()
                    .size_full()
                    .flex()
                    .flex_col()
                    .children(navbar)
                    .child(div().flex_1().min_h_0().child(content)),
            ));

        div()
            .relative()
            .size_full()
            .font_family(crate::theme::FONT_UI)
            .text_size(crate::theme::TEXT_SIZE)
            .bg(c.bg)
            .text_color(c.fg)
            .child(split)
            .when(self.state.nav.settings_open(), |d| {
                d.child(crate::ui::settings_modal::render_settings_modal(
                    self,
                    &self.state,
                    &self.settings_focus,
                    cx,
                ))
            })
    }
}
