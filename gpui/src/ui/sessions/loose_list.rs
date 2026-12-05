//! Loose sessions list and empty state (`docs/features/sesiones.md`, states 1 & 2).
use super::loose::{machine_badge, runtime_badge, short_folder, LooseSessionsHost};
use crate::i18n::{fill, tr};
use crate::protocol::nodes::NodeSummary;
use crate::state::nodes_state::machines;
use crate::protocol::loose::LooseSession;
use crate::state::loose_state::LooseSessionsState;
use crate::theme::{theme_colors, PotionColors};
use crate::ui::kit::{
    banner, card, empty_state, icon_button, list_row, loading, page, page_column, page_header,
    page_scroll, row_text, segment, spinner_ring, Density, IconFill, PillSize, SegmentLook, Tone,
    READING_WIDTH,
};
use crate::ui::sidebar_state::{ago, session_label};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, AnyElement, Context, FontWeight, InteractiveElement, IntoElement, ParentElement,
    SharedString, StatefulInteractiveElement, Styled,
};

pub fn render_loose_list<V: LooseSessionsHost>(
    state: &LooseSessionsState,
    nodes: &[NodeSummary],
    now: i64,
    dark: bool,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(dark);
    let visible = state.visible_sessions();

    let header = page_header(
        tr("Sessions"),
        Some(if nodes.is_empty() {
            tr("Conversations from runtimes installed on this machine")
        } else {
            tr("Conversations from runtimes installed on your machines")
        }),
        c,
    )
    .children(state.loading.then(|| {
        div()
            .id("loose_loading_indicator")
            .flex()
            .items_center()
            .gap(px(6.0))
            .child(spinner_ring("loose_list_spinner", 16.0, c.muted))
            .child(loading(Some(tr("Loading sessions…")), c))
            .test_support()
    }))
    .child(
        icon_button("loose_refresh", "refresh", 32.0, IconFill::Ghost, false, c)
            .on_click(cx.listener(|v, _, _, cx| v.on_refresh_loose_sessions(cx))),
    );

    let filters = (!state.runtimes.is_empty()).then(|| {
        div()
            .px(px(24.0))
            .pb(px(12.0))
            .flex()
            .flex_wrap()
            .items_center()
            .gap(px(6.0))
            .child(
                segment(
                    "loose_filter_all",
                    tr("All"),
                    state.filter.is_none(),
                    SegmentLook::Filled,
                    None,
                )
                .on_click(cx.listener(|v, _, _, cx| v.on_filter_loose_runtime(None, cx))),
            )
            .children(state.filter_runtimes().into_iter().map(|info| {
                let rt = info.runtime;
                let id = SharedString::from(format!("loose_filter_{}", rt.as_str()));
                segment(
                    id,
                    info.name.clone(),
                    state.filter == Some(rt),
                    SegmentLook::Filled,
                    None,
                )
                .on_click(cx.listener(move |v, _, _, cx| v.on_filter_loose_runtime(Some(rt), cx)))
            }))
    });

    // With more than one machine: filter by machine (state 1).
    let machine_filters = (!nodes.is_empty()).then(|| {
        div()
            .px(px(24.0))
            .pb(px(12.0))
            .flex()
            .flex_wrap()
            .items_center()
            .gap(px(6.0))
            .child(
                segment("loose_filter_machine_all", tr("All machines"), state.machine_filter.is_none(), SegmentLook::Filled, None)
                    .on_click(cx.listener(|v, _, _, cx| v.on_filter_loose_machine(None, cx))),
            )
            .children(machines(nodes).into_iter().map(|m| {
                let key = m.node_id.clone().unwrap_or_default();
                let id = SharedString::from(format!("loose_filter_machine_{}", m.node_id.as_deref().unwrap_or("main")));
                let label = if m.online { m.name } else { fill(tr("{} · offline"), &[&m.name]) };
                segment(id, label, state.machine_filter.as_deref() == Some(key.as_str()), SegmentLook::Filled, None)
                    .on_click(cx.listener(move |v, _, _, cx| v.on_filter_loose_machine(Some(key.clone()), cx)))
            }))
    });
    let error_banner = state.error.as_ref().map(|err| {
        div()
            .px(px(24.0))
            .pb(px(12.0))
            .flex()
            .justify_center()
            .child(banner(Tone::Err, "wifi-off", Label::new(err.clone()), c).max_w(px(READING_WIDTH)))
    });

    let body: AnyElement = if visible.is_empty() && state.loading {
        div()
            .id("loose_loading_body")
            .size_full()
            .min_h(px(240.0))
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .gap(px(10.0))
            .child(spinner_ring("loose_body_spinner", 22.0, c.muted))
            .child(loading(Some(tr("Loading sessions…")), c))
            .test_support()
            .into_any_element()
    } else if visible.is_empty() {
        render_empty_state(state, c).into_any_element()
    } else {
        page_column(READING_WIDTH)
            .gap(px(4.0))
            .children(visible.into_iter().map(|s| render_row(s, nodes, now, c, cx)))
            .into_any_element()
    };

    page(c)
        .child(header)
        .children(filters)
        .children(machine_filters)
        .children(error_banner)
        .child(
            page_scroll("loose_sessions_scroll")
                .items_center()
                .px(px(24.0))
                .pb(px(24.0))
                .child(body),
        )
}

fn render_empty_state(state: &LooseSessionsState, c: PotionColors) -> impl IntoElement {
    let runtimes = state.searched_runtimes();
    let has_searched = runtimes.iter().any(|r| !r.searched.is_empty());
    let body = if has_searched {
        tr("Checked these locations:")
    } else {
        tr("No runtimes with local sessions were found.")
    };

    let searched_list = has_searched.then(|| {
        card(c.surface, 12.0, 12.0, true, c)
            .w_full()
            .max_w(px(520.0))
            .mt(px(8.0))
            .gap(px(8.0))
            .children(runtimes.into_iter().filter(|r| !r.searched.is_empty()).map(|info| {
                div()
                    .flex()
                    .flex_col()
                    .gap(px(2.0))
                    .child(Label::new(info.name.clone()).font_weight(FontWeight::MEDIUM).text_color(c.fg))
                    .children(info.searched.iter().map(|path| {
                        Label::new(path.clone())
                            .font_family(crate::theme::FONT_MONO)
                            .text_color(c.muted)
                    }))
            }))
    });

    empty_state("empty_state", Some(tr("No sessions found on this machine")), body, c)
        .children(searched_list)
        .test_support()
}

fn render_row<V: LooseSessionsHost>(
    session: &LooseSession,
    nodes: &[NodeSummary],
    now: i64,
    c: PotionColors,
    cx: &mut Context<V>,
) -> impl IntoElement + use<V> {
    let row_id = SharedString::from(format!("loose_session_row_{}", session.id));
    let title = session_label(&session.title);
    let folder = short_folder(&session.project_dir);
    let age = ago(session.updated_at, now);
    let meta = match session.git_branch.as_deref().filter(|b| !b.is_empty()) {
        Some(branch) => format!("{folder} · {branch}"),
        None => folder,
    };
    let clicked = session.clone();

    list_row(row_id, Density::Normal, false, false, c)
        .on_click(cx.listener(move |v, _, _, cx| v.on_open_loose_session(clicked.clone(), cx)))
        .child(row_text(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .truncate()
                        .child(Label::new(title).font_weight(FontWeight::MEDIUM).text_color(c.fg)),
                )
                .child(runtime_badge(session.runtime, PillSize::Small, c))
                .children(machine_badge(session.node_id.as_deref(), nodes, c))
                .child(div().flex_none().child(Label::new(age).text_color(c.muted))),
            Some(div().truncate().child(Label::new(meta).text_color(c.muted)).into_any_element()),
        ))
}
