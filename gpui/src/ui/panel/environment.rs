use crate::i18n::tr;
use crate::protocol::workspace::RepoHealth;
use crate::state::panel_state::{harden_repo_card_payload, PanelState};
use crate::theme::theme_colors;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    StatefulInteractiveElement, Styled,
};

pub trait EnvironmentHost: Sized + 'static {
    fn on_list_folder(&mut self, path: Option<String>, cx: &mut Context<Self>);
    fn on_clone_github(&mut self, repo: String, parent_dir: String, cx: &mut Context<Self>);
    fn on_check_health(&mut self, dir: String, cx: &mut Context<Self>);
    fn on_harden_repo(&mut self, health: RepoHealth, cx: &mut Context<Self>);
    fn on_open_session_in_dir(&mut self, dir: String, cx: &mut Context<Self>);
}

pub fn render_environment_panel<V: EnvironmentHost>(
    panel: &PanelState,
    session_dir: Option<&str>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);

    div()
        .id("env_panel_scroll")
        .flex_1()
        .min_h_0()
        .overflow_y_scroll()
        .p(px(12.0))
        .flex()
        .flex_col()
        .gap(px(16.0))
        .child(render_repo_health_section(panel, session_dir, dark, cx))
        .child(render_folders_section(panel, dark, cx))
        .child(render_github_section(panel, dark, cx))
        .border_color(c.border)
}

fn render_repo_health_section<V: EnvironmentHost>(
    panel: &PanelState,
    session_dir: Option<&str>,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let score = panel.repo_health.as_ref().map(|h| {
        let ok = h.checks.iter().filter(|x| x.ok).count();
        format!("{ok}/{}", h.checks.len())
    });

    div()
        .id("repo_health")
        .p(px(10.0))
        .rounded(px(10.0))
        .bg(c.surface2)
        .border_1()
        .border_color(c.border)
        .flex()
        .flex_col()
        .gap(px(8.0))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).child(Label::new("Repo health")))
                .children(score.map(|s| div().text_xs().text_color(c.muted).child(Label::new(s))))
                .children(session_dir.map(|d| {
                    let dir = d.to_string();
                    Button::new("refresh_health_btn")
                        .ghost()
                        .label("Comprobar")
                        .on_click(cx.listener(move |v, _, _, cx| v.on_check_health(dir.clone(), cx)))
                })),
        )
        .children((panel.health_loading || (panel.repo_health.is_none() && session_dir.is_some())).then(|| {
            div().text_xs().text_color(c.muted).child(Label::new("Checking…"))
        }))
        .children((!panel.health_loading && panel.repo_health.is_none() && session_dir.is_none()).then(|| {
            div().text_xs().text_color(c.muted).child(tr("Open a session with a project folder."))
        }))
        .children(panel.repo_health.as_ref().map(|h| {
            let harden_available = harden_repo_card_payload(h).is_some();
            let cloned_health = h.clone();
            div()
                .flex()
                .flex_col()
                .gap(px(6.0))
                .children(h.checks.iter().map(|chk| {
                    div()
                        .flex()
                        .items_start()
                        .gap(px(8.0))
                        .child(div().text_xs().font_weight(FontWeight::BOLD).text_color(if chk.ok { c.ok } else { c.err }).child(if chk.ok { "✓" } else { "✕" }))
                        .child(
                            div()
                                .flex_1()
                                .flex()
                                .flex_col()
                                .child(div().text_xs().font_weight(FontWeight::MEDIUM).text_color(c.fg).child(chk.label.clone()))
                                .child(div().text_xs().text_color(c.muted).child(chk.detail.clone())),
                        )
                }))
                .children(harden_available.then(|| {
                    Button::new("harden_repo_btn")
                        .outline()
                        .label("Harden repo")
                        .on_click(cx.listener(move |v, _, _, cx| v.on_harden_repo(cloned_health.clone(), cx)))
                }))
        }))
}

fn render_folders_section<V: EnvironmentHost>(
    panel: &PanelState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let Some(listing) = panel.folders.as_ref() else {
        return div()
            .flex()
            .items_center()
            .justify_between()
            .child(div().text_xs().text_color(c.muted).child(tr("Host folders")))
            .child(
                Button::new("load_folders_btn")
                    .ghost()
                    .label("Explorar")
                    .on_click(cx.listener(|v, _, _, cx| v.on_list_folder(None, cx))),
            )
            .into_any_element();
    };

    let parent = listing.parent.clone();
    let cur = listing.path.clone();
    div()
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(
            div()
                .flex()
                .items_center()
                .justify_between()
                .gap(px(6.0))
                .child(div().flex_1().min_w_0().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.fg).truncate().child(cur.clone()))
                .children(parent.map(|p| {
                    Button::new("folder_up_btn")
                        .ghost()
                        .label("..")
                        .on_click(cx.listener(move |v, _, _, cx| v.on_list_folder(Some(p.clone()), cx)))
                }))
                .child(
                    Button::new("use_folder_btn")
                        .primary()
                        .label(tr("Open here"))
                        .on_click(cx.listener(move |v, _, _, cx| v.on_open_session_in_dir(cur.clone(), cx))),
                ),
        )
        .children(listing.entries.iter().enumerate().map(|(ix, e)| {
            let p = e.path.clone();
            div()
                .id(("folder_entry", ix))
                .cursor_pointer()
                .px(px(8.0))
                .py(px(5.0))
                .rounded(px(6.0))
                .bg(c.surface2)
                .flex()
                .items_center()
                .justify_between()
                .on_click(cx.listener(move |v, _, _, cx| v.on_list_folder(Some(p.clone()), cx)))
                .child(div().text_xs().text_color(c.fg).child(e.name.clone()))
                .children(e.is_git.then(|| div().text_xs().text_color(c.ok).child("git")))
        }))
        .into_any_element()
}

fn render_github_section<V: EnvironmentHost>(
    panel: &PanelState,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let parent_dir = panel
        .folders
        .as_ref()
        .map(|f| f.path.clone())
        .unwrap_or_default();

    div()
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(div().text_xs().font_weight(FontWeight::SEMIBOLD).text_color(c.muted).child("GITHUB"))
        .children(panel.github_repos.is_empty().then(|| {
            div().text_xs().text_color(c.muted).child(tr("No repositories listed."))
        }))
        .children(panel.github_repos.iter().take(8).enumerate().map(|(ix, r)| {
            let name = r.name_with_owner.clone();
            let dir = parent_dir.clone();
            div()
                .px(px(8.0))
                .py(px(6.0))
                .rounded(px(6.0))
                .bg(c.surface2)
                .flex()
                .items_center()
                .justify_between()
                .gap(px(8.0))
                .child(div().flex_1().min_w_0().text_xs().text_color(c.fg).truncate().child(r.name_with_owner.clone()))
                .child(
                    Button::new(("clone_repo", ix))
                        .outline()
                        .label("Clonar")
                        .on_click(cx.listener(move |v, _, _, cx| v.on_clone_github(name.clone(), dir.clone(), cx))),
                )
        }))
}
