use crate::protocol::board_requests::CardCreatePayload;
use crate::protocol::models::{FolderListing, GithubRepo};
use crate::protocol::terminal::{BackgroundTask, TaskOutput, TaskStatus, TerminalInfo};
use crate::protocol::workspace::{HealthCheckId, RepoHealth, WorkspaceChanges};
use std::num::NonZeroU16;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum RightPanelTab {
    #[default]
    Closed,
    Changes,
    Environment,
    Terminal,
    /// What the agent is doing, and its plan (docs/features/panel-agente.md).
    Agent,
    Browser,
}

/// State for right-hand panels (changes/diff, environment + repo health, PTY terminal + tasks).
pub struct PanelState {
    pub tab: RightPanelTab,
    pub changes: Option<WorkspaceChanges>,
    /// MCP servers of each session, from `session.connectors` (the Agent tab's "Connectors").
    pub connectors: std::collections::HashMap<String, Vec<crate::protocol::connectors::McpConnector>>,
    /// Plan and subagents of each session, from `session.crew` (band above the composer, Agent tab).
    pub crew: std::collections::HashMap<String, crate::protocol::crew::SessionCrew>,
    pub selected_diff_path: Option<String>,
    pub diff_text: Option<String>,
    pub folders: Option<FolderListing>,
    pub github_repos: Vec<GithubRepo>,
    pub repo_health: Option<RepoHealth>,
    pub health_loading: bool,
    pub terminal_id: Option<String>,
    pub terminal_shell: Option<String>,
    pub parser: vt100::Parser,
    pub terminal_ended: bool,
    pub terminal_error: Option<String>,
    pub cols: u16,
    pub rows: u16,
    pub tasks: Vec<BackgroundTask>,
    pub selected_task: Option<(String, String)>,
    pub task_output: Option<TaskOutput>,
    pub browser: crate::state::browser_state::BrowserPaneState,
}

impl std::fmt::Debug for PanelState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PanelState")
            .field("tab", &self.tab)
            .field("terminal_id", &self.terminal_id)
            .field("tasks_len", &self.tasks.len())
            .finish()
    }
}

fn nz(v: u16) -> NonZeroU16 {
    NonZeroU16::new(v.max(1)).expect("non-zero u16")
}

impl Default for PanelState {
    fn default() -> Self {
        let (cols, rows) = (80, 24);
        Self {
            tab: RightPanelTab::Closed,
            changes: None,
            connectors: Default::default(),
            crew: Default::default(),
            selected_diff_path: None,
            diff_text: None,
            folders: None,
            github_repos: Vec::new(),
            repo_health: None,
            health_loading: false,
            terminal_id: None,
            terminal_shell: None,
            parser: vt100::Parser::new(nz(rows), nz(cols), 1000),
            terminal_ended: false,
            terminal_error: None,
            cols,
            rows,
            tasks: Vec::new(),
            selected_task: None,
            task_output: None,
            browser: Default::default(),
        }
    }
}

impl PanelState {
    pub fn open_terminal(&mut self, info: &TerminalInfo) {
        self.terminal_id = Some(info.terminal_id.clone());
        self.terminal_shell = Some(info.shell.clone());
        self.terminal_ended = false;
        self.terminal_error = None;
        self.parser = vt100::Parser::new(nz(self.rows), nz(self.cols), 1000);
        if !info.backlog.is_empty() {
            self.parser.process(info.backlog.as_bytes());
        }
    }

    pub fn feed_output(&mut self, terminal_id: &str, data: &str) {
        if self.terminal_id.as_deref() == Some(terminal_id) {
            self.parser.process(data.as_bytes());
        }
    }

    pub fn mark_exit(&mut self, terminal_id: &str) {
        if self.terminal_id.as_deref() == Some(terminal_id) {
            self.terminal_ended = true;
        }
    }

    pub fn resize_terminal(&mut self, cols: u16, rows: u16) -> bool {
        let cols = cols.max(10);
        let rows = rows.max(4);
        if self.cols == cols && self.rows == rows {
            return false;
        }
        self.cols = cols;
        self.rows = rows;
        self.parser.screen_mut().set_size(nz(rows), nz(cols));
        true
    }

    pub fn upsert_task(&mut self, task: BackgroundTask) {
        if let Some(existing) = self
            .tasks
            .iter_mut()
            .find(|t| t.session_id == task.session_id && t.task_id == task.task_id)
        {
            *existing = task;
        } else {
            self.tasks.insert(0, task);
        }
    }

    pub fn running_tasks_count(&self) -> usize {
        self.tasks
            .iter()
            .filter(|t| t.status == TaskStatus::Running)
            .count()
    }
}

/// Builds the "Harden repo" Backlog card payload (mirror of `HarnessCards.kt`), or `None` if 5/5 ok.
pub fn harden_repo_card_payload(health: &RepoHealth) -> Option<CardCreatePayload> {
    let missing: Vec<_> = health.checks.iter().filter(|c| !c.ok).collect();
    if missing.is_empty() {
        return None;
    }
    let stack = if health.stack.is_empty() {
        "unknown: look at the files first".to_string()
    } else {
        health.stack.join(", ")
    };
    let todo = missing
        .iter()
        .map(|c| format!("- {}: {} {}", c.label, c.detail, how_for(c.id)))
        .collect::<Vec<_>>()
        .join("\n");
    let labels = missing
        .iter()
        .map(|c| c.label.to_lowercase())
        .collect::<Vec<_>>()
        .join(", ");
    let body = format!(
        "Make this repo able to catch broken work by itself, so agents can't hand in something that doesn't build or pass.\n\nStack: {stack}\n\nMissing:\n{todo}\n\nRules:\n- Use the usual tools for this stack; don't add a dependency where a config file is enough.\n- Don't change production logic. If a new check fails on existing code, note it in a comment instead of rewriting the code.\n- Prove each command works with `harness_run` before saving the harness with `harness_save`. Mark the fast gates (typecheck, lint, unit) `\"on\": [\"turn\", \"review\"]`."
    );
    Some(CardCreatePayload {
        project_dir: health.dir.clone(),
        title: format!("Harden repo: {labels}"),
        body,
        feature: None,
    })
}

fn how_for(id: HealthCheckId) -> &'static str {
    match id {
        HealthCheckId::Harness => "Write `.potion/harness.json` with a gate per check below (build/typecheck, lint, tests).",
        HealthCheckId::Lint => "Set up the standard linter/formatter for the stack and a command that fails on errors.",
        HealthCheckId::Tests => "Set up the test runner with one real test that exercises existing code.",
        HealthCheckId::FeatureMap => "Create `docs/features/` with a `_template.md` and one map for the main screen or flow.",
        HealthCheckId::Ci => "Add `.github/workflows/ci.yml` running the same commands as the harness on push and pull request.",
    }
}
