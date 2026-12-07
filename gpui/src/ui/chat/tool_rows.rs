//! Filas de herramientas del chat: la fila suelta y el grupo plegable
//! (`docs/features/herramientas-en-el-chat.md`). Las usa `feed.rs`.
use super::feed::ChatFeedHost;
use crate::i18n::tr;
use crate::state::tool_groups::{kind_of, readable_summary, ToolGroup, ToolKind};
use crate::state::transcript::TranscriptItem;
use crate::theme::theme_colors;
use crate::ui::icons::icon as potion_icon;
use crate::ui::kit::{card, list_row, spinner_ring, Density};
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::label::Label;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled,
};

/// Icono de la tabla tipo → icono (`docs/features/herramientas-en-el-chat.md`).
fn kind_icon_name(kind: ToolKind) -> &'static str {
    match kind {
        ToolKind::Bash => "terminal",
        ToolKind::Edit => "edit",
        ToolKind::Read => "file",
        ToolKind::Search => "search",
        ToolKind::Mcp => "plug",
        ToolKind::Agent => "brain",
        ToolKind::Other => "layers",
    }
}

#[allow(clippy::too_many_arguments)]
pub(super) fn render_tool_row<V: ChatFeedHost>(
    host: &V,
    tool_use_id: &str,
    name: &str,
    summary: &str,
    result: Option<&str>,
    output: Option<&str>,
    is_error: bool,
    dark: bool,
    cx: &mut Context<V>,
) -> gpui_kit::AnyElement {
    let c = theme_colors(dark);
    let expanded = host.is_tool_expanded(tool_use_id);
    let body = output.or(result);
    let (badge_c, badge_lbl) = if is_error {
        (c.err, "Error")
    } else if body.is_some() {
        (c.ok, tr("OK"))
    } else {
        (c.info, tr("running"))
    };
    let toggle_lbl = tr(if expanded { "Collapse" } else { "Show result" });
    let id_toggle = tool_use_id.to_string();
    let header = list_row(SharedString::from(format!("tool_row_{tool_use_id}")), Density::Compact, false, true, c)
        .on_click(cx.listener(move |v, _, _, cx| v.on_toggle_tool(id_toggle.clone(), cx)))
        .child(
            div()
                .id(SharedString::from(format!("tool_icon_{tool_use_id}")))
                .test_support()
                .flex_none()
                .child(potion_icon(kind_icon_name(kind_of(name)), 14.0, badge_c)),
        )
        .child(
            div().flex_1().min_w_0().when(!expanded, |d| d.truncate()).child(
                Label::new(SharedString::from(readable_summary(summary)))
                    .font_family(crate::theme::FONT_MONO)
                    .text_color(c.fg),
            ),
        )
        .child(Label::new(badge_lbl).font_weight(FontWeight::MEDIUM).text_color(badge_c))
        .children(body.is_some().then(|| Label::new(toggle_lbl).text_color(c.muted)));

    let out_c = if is_error { c.err } else { c.muted };
    card(c.surface2, 10.0, 4.0, true, c)
        .child(header)
        .children(expanded.then_some(body).flatten().map(|text| {
            div()
                .id(SharedString::from(format!("tool_output_{tool_use_id}")))
                .max_h(px(240.0))
                .overflow_y_scroll()
                .flex()
                .flex_col()
                .mt(px(4.0))
                .mx(px(4.0))
                .mb(px(4.0))
                .p(px(8.0))
                .rounded(px(8.0))
                .bg(c.bg)
                .font_family(crate::theme::FONT_MONO)
                .text_color(out_c)
                .child(Label::new(SharedString::from(text.to_string())).font_family(crate::theme::FONT_MONO).text_color(out_c))
        }))
        .into_any_element()
}

/// Grupo plegable de herramientas del mismo tipo: "Bash · 3 calls". Al abrirlo, una fila por llamada.
pub(super) fn render_tool_group<V: ChatFeedHost>(
    host: &V,
    group: &ToolGroup,
    dark: bool,
    cx: &mut Context<V>,
) -> gpui_kit::AnyElement {
    let c = theme_colors(dark);
    let first_id = match group.tools.first() {
        Some(TranscriptItem::Tool { tool_use_id, .. }) => tool_use_id.clone(),
        _ => String::new(),
    };
    let group_key = format!("group:{first_id}");
    let expanded = host.is_tool_expanded(&group_key);
    let running = group.running();
    let (badge_c, badge_lbl): (gpui_kit::Hsla, SharedString) = if running {
        // En curso manda el peor estado: con una llamada fallida, todo el grupo va en rojo.
        if group.has_error() { (c.err, tr("running").into()) } else { (c.info, tr("running").into()) }
    } else if group.has_error() {
        (c.err, "Error".into())
    } else {
        (c.ok, tr("OK").into())
    };
    let toggle_lbl = tr(if expanded { "Collapse" } else { "Show result" });
    let id_toggle = group_key.clone();
    // El peor estado tiñe todo el grupo (error > en curso > ok): con error, hasta el spinner va en rojo.
    let leading: gpui_kit::AnyElement = if running {
        spinner_ring(SharedString::from(format!("tool_group_spin_{first_id}")), 14.0, badge_c).into_any_element()
    } else {
        div()
            .id(SharedString::from(format!("tool_group_icon_{first_id}")))
            .test_support()
            .flex_none()
            .child(potion_icon(kind_icon_name(kind_of(&group.name)), 14.0, badge_c))
            .into_any_element()
    };
    let header = list_row(SharedString::from(format!("tool_group_{first_id}")), Density::Compact, false, true, c)
        .on_click(cx.listener(move |v, _, _, cx| v.on_toggle_tool(id_toggle.clone(), cx)))
        .child(leading)
        .child(
            div().flex_1().min_w_0().when(!expanded, |d| d.truncate()).child(
                Label::new(SharedString::from(format!("{} · {} calls", group.name, group.tools.len())))
                    .font_family(crate::theme::FONT_MONO)
                    .text_color(c.fg),
            ),
        )
        .child(Label::new(badge_lbl).font_weight(FontWeight::MEDIUM).text_color(badge_c))
        .child(Label::new(toggle_lbl).text_color(c.muted));

    let mut col = div().w_full().flex().flex_col().gap(px(8.0)).child(card(c.surface2, 10.0, 4.0, true, c).child(header));
    if expanded {
        for tool in &group.tools {
            if let TranscriptItem::Tool { tool_use_id, name, summary, result, output, is_error, .. } = tool {
                col = col.child(render_tool_row(host, tool_use_id, name, summary, result.as_deref(), output.as_deref(), *is_error, dark, cx));
            }
        }
    }
    col.into_any_element()
}
