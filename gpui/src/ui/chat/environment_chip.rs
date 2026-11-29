//! Environment indicator in the composer footer (`docs/features/pie-del-compositor.md`, states 1–6):
//! folder, git branch and worktree badge on the left, switching to icon-only with tooltips when narrow.
use crate::i18n::tr;
use crate::protocol::workspace::WorkspaceChanges;
use crate::state::board_helpers::project_name;
use crate::theme::PotionColors;
use crate::ui::icons::icon;
use crate::ui::kit::text_tooltip;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, InteractiveElement, IntoElement, ParentElement, StatefulInteractiveElement, Styled,
};

/// Pure presentation model for the composer footer environment chip.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EnvironmentLabel {
    pub folder: String,
    pub no_environment: bool,
    pub branch: Option<String>,
    pub is_worktree: bool,
}

/// True when `dir` is empty or points to the hub's default `~/.potion/chats` area.
pub fn is_no_environment_dir(dir: &str) -> bool {
    let trimmed = dir.trim();
    if trimmed.is_empty() {
        return true;
    }
    let norm = trimmed.replace('\\', "/");
    let stripped = norm.trim_end_matches('/');
    stripped.ends_with("/.potion/chats") || stripped.contains("/.potion/chats/")
}

/// Pure function computing folder, git branch and worktree status for the composer footer.
pub fn environment_label(
    project_dir: Option<&str>,
    changes: Option<&WorkspaceChanges>,
) -> EnvironmentLabel {
    let effective = changes
        .map(|c| c.project_dir.as_str())
        .filter(|d| !d.trim().is_empty())
        .or(project_dir)
        .unwrap_or("")
        .trim();

    let hub_says_chat = changes.is_some_and(|c| c.chat == Some(true));
    if hub_says_chat || is_no_environment_dir(effective) {
        return EnvironmentLabel {
            folder: tr("No environment").to_string(),
            no_environment: true,
            branch: None,
            is_worktree: false,
        };
    }

    let branch = changes
        .filter(|c| c.is_git)
        .and_then(|c| c.branch.as_deref())
        .map(str::trim)
        .filter(|b| !b.is_empty())
        .map(String::from);
    let is_worktree = changes.is_some_and(|c| c.is_git && c.worktree == Some(true));

    EnvironmentLabel {
        folder: project_name(effective).to_string(),
        no_environment: false,
        branch,
        is_worktree,
    }
}

/// Decides whether the environment chip must collapse to icons only so right-hand controls never clip (State 5).
pub fn should_use_compact_env(
    available_width: f32,
    env: &EnvironmentLabel,
    right_controls_width: f32,
) -> bool {
    let mut needed = 14.0 + 4.0 + (env.folder.chars().count() as f32) * 7.2;
    if let Some(branch) = env.branch.as_deref() {
        needed += 10.0 + 14.0 + 4.0 + (branch.chars().count() as f32) * 7.2;
    }
    if env.is_worktree {
        needed += 8.0 + 14.0;
    }
    needed + right_controls_width + 24.0 > available_width
}

/// Renders the left-aligned environment chip (`environment_chip`, `env_folder`, `env_branch`, `env_worktree`).
pub fn render_environment_chip(
    env: &EnvironmentLabel,
    icon_only: bool,
    c: PotionColors,
) -> impl IntoElement {
    let folder_color = if env.no_environment { c.muted } else { c.fg };
    let folder_tip = env.folder.clone();
    let folder_el = div()
        .id("env_folder")
        .flex()
        .items_center()
        .gap(px(4.0))
        .tooltip(text_tooltip("env_folder_tip", folder_tip, c))
        .child(icon("folder", 14.0, folder_color))
        .when(!icon_only, |d| {
            d.child(Label::new(env.folder.clone()).text_color(folder_color))
        })
        .test_support();

    let branch_el = env.branch.as_ref().map(|branch| {
        div()
            .id("env_branch")
            .flex()
            .items_center()
            .gap(px(4.0))
            .tooltip(text_tooltip("env_branch_tip", branch.clone(), c))
            .child(icon("git-branch", 14.0, c.muted))
            .when(!icon_only, |d| {
                d.child(Label::new(branch.clone()).text_color(c.muted))
            })
            .test_support()
    });

    let worktree_el = env.is_worktree.then(|| {
        div()
            .id("env_worktree")
            .flex()
            .items_center()
            .tooltip(text_tooltip("env_worktree_tip", tr("Worktree"), c))
            .child(icon("worktree", 14.0, c.muted))
            .test_support()
    });

    div()
        .id("environment_chip")
        .min_w_0()
        .flex()
        .items_center()
        .gap(px(10.0))
        .child(folder_el)
        .children(branch_el)
        .children(worktree_el)
        .test_support()
}
