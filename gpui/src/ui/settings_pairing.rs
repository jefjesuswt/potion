use crate::i18n::{fill, tr};
use crate::protocol::workspace::PairingInfo;
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::kit::{field, pill_button, section, PillVariant};
use crate::ui::phase4_inputs::Phase4Inputs;
use gpui_kit::base::TestSupportExt;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::component::Sizable;
use gpui_kit::{
    div, px, rgb, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, Styled, Window,
};
use qrcode::{Color as QrColor, QrCode};

/// Matches `buildPairingUri` in Compose (`PairingPayload.kt`) and hub (`pairing-url.ts`).
pub fn build_pairing_uri(ws_url: &str, token: &str) -> String {
    format!(
        "potion://pair?url={}&token={}",
        encode_query_component(ws_url),
        encode_query_component(token),
    )
}

fn encode_query_component(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for &b in value.as_bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push('%');
            out.push(HEX[(b >> 4) as usize] as char);
            out.push(HEX[(b & 0x0F) as usize] as char);
        }
    }
    out
}

const HEX: &[u8; 16] = b"0123456789ABCDEF";

/// Encodes `content` as an ISO/IEC 18004 QR code matrix (`true` = dark module).
pub fn encode_qr_matrix(content: &str) -> Option<Vec<Vec<bool>>> {
    let code = QrCode::new(content.as_bytes()).ok()?;
    let size = code.width();
    let colors = code.into_colors();
    let mut rows = Vec::with_capacity(size);
    for y in 0..size {
        let row = (0..size)
            .map(|x| colors[y * size + x] == QrColor::Dark)
            .collect();
        rows.push(row);
    }
    Some(rows)
}

/// Returns `true` when there is no pairing PIN yet or the current one has expired.
pub fn pairing_needs_refresh(info: Option<&PairingInfo>, now_ms: i64) -> bool {
    match info {
        None => true,
        Some(p) => now_ms >= p.expires_at,
    }
}

/// Settings → Hub: the PIN and QR to pair a phone, and pairing this app with another hub.
pub trait PairingHost: Sized + 'static {
    fn pairing_inputs(&self) -> &Phase4Inputs;
    fn pairing_token(&self) -> Option<String> { None }
    fn on_refresh_pairing(&mut self, cx: &mut Context<Self>);
    fn on_pair(&mut self, window: &mut Window, cx: &mut Context<Self>);
}

pub fn pairing_section<V: PairingHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let inputs = host.pairing_inputs();
    let info = state.phase4.pairing_info.as_ref();
    let token = host.pairing_token().filter(|t| !t.trim().is_empty());

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64);

    let new_pin_btn = pill_button("pairing_refresh", tr("New PIN"), PillVariant::Outline)
        .small()
        .on_click(cx.listener(|view, _, _, cx| view.on_refresh_pairing(cx)));

    let details: gpui_kit::AnyElement = match info {
        Some(info) => {
            let qr_el = token
                .as_deref()
                .map(|tok| build_pairing_uri(&info.ws_url, tok))
                .and_then(|uri| encode_qr_matrix(&uri))
                .map(render_qr_code);
            let info_col = div()
                .id("pairing_info_col")
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .items_start()
                .gap(px(8.0))
                .child(
                    Label::new(info.ws_url.clone())
                        .id("pairing_ws_url")
                        .text_color(c.muted),
                )
                .child(
                    div()
                        .id("pairing_pin_box")
                        .child(
                            Label::new(spaced_pin(&info.pin))
                                .id("pairing_pin")
                                .font_weight(FontWeight::MEDIUM),
                        )
                        .test_support(),
                )
                .child(
                    Label::new(format_expires(info.expires_at, now_ms))
                        .id("pairing_expires")
                        .text_color(c.muted),
                )
                .child(new_pin_btn)
                .test_support();
            div()
                .w_full()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(20.0))
                .children(qr_el)
                .child(info_col)
                .into_any_element()
        }
        None => div()
            .flex()
            .items_center()
            .gap(px(12.0))
            .child(Label::new(tr("Generating pairing…")).id("pairing_loading").text_color(c.muted))
            .child(new_pin_btn)
            .into_any_element(),
    };

    section(tr("Pair a device"), c)
        .child(
            Label::new(tr("Scan the QR code or enter the WebSocket URL and the 6-digit PIN."))
                .text_color(c.muted),
        )
        .child(details)
        .children(
            state
                .phase4
                .pairing_error
                .as_ref()
                .map(|error| Label::new(error.clone()).id("pairing_error").text_color(c.err)),
        )
        .child(
            div()
                .id("pairing_manual_form")
                .w_full()
                .pt(px(4.0))
                .flex()
                .flex_col()
                .gap(px(8.0))
                .child(
                    div()
                        .w_full()
                        .flex()
                        .gap(px(8.0))
                        .child(field("WebSocket URL", Input::new(&inputs.pairing_ws)))
                        .child(field("PIN", Input::new(&inputs.pairing_pin))),
                )
                .child(
                    div().flex().justify_start().child(
                        Button::new("pairing_pair")
                            .primary()
                            .label(tr("Pair"))
                            .on_click(cx.listener(|view, _, window, cx| view.on_pair(window, cx))),
                    ),
                )
                .test_support(),
        )
}

/// Renders a scannable black-on-white QR code with quiet-zone padding (Compose `QrCodeImage`).
fn render_qr_code(matrix: Vec<Vec<bool>>) -> impl IntoElement {
    let size = matrix.len().max(1);
    let cell_px = (196.0 / size as f32).clamp(3.0, 6.0).floor();
    let black = rgb(0x000000);
    let white = rgb(0xFFFFFF);
    div()
        .id("pairing_qr")
        .flex_none()
        .p(px(12.0))
        .rounded(px(12.0))
        .bg(white)
        .flex()
        .flex_col()
        .children(matrix.into_iter().map(move |row| {
            div().flex().flex_row().children(row.into_iter().map(move |on| {
                div().w(px(cell_px)).h(px(cell_px)).bg(if on { black } else { white })
            }))
        }))
        .test_support()
}

fn spaced_pin(pin: &str) -> String {
    pin.as_bytes()
        .chunks(3)
        .map(|chunk| String::from_utf8_lossy(chunk))
        .collect::<Vec<_>>()
        .join(" ")
}

/// Formats a pairing PIN expiry timestamp (epoch ms) as remaining time ("expires in 4 min").
pub fn format_expires(expires_at: i64, now_ms: i64) -> String {
    format_expires_with(expires_at, now_ms, tr)
}

fn format_expires_with(expires_at: i64, now_ms: i64, translate: fn(&'static str) -> &'static str) -> String {
    let rem_ms = expires_at - now_ms;
    if rem_ms <= 0 {
        return translate("expired").to_string();
    }
    let unit = if rem_ms < 60_000 {
        let secs = ((rem_ms + 999) / 1_000).max(1);
        format!("{secs} s")
    } else if rem_ms < 3_600_000 {
        format!("{} min", rem_ms / 60_000)
    } else {
        format!("{} h", rem_ms / 3_600_000)
    };
    fill(translate("expires in {}"), &[&unit])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_remaining_time_instead_of_raw_timestamp() {
        let now = 1_795_919_200_000;
        assert_eq!(format_expires_with(now + 269_418, now, |s| s), "expires in 4 min");
        assert_eq!(format_expires_with(now + 45_000, now, |s| s), "expires in 45 s");
        assert_eq!(format_expires_with(now + 7_200_000, now, |s| s), "expires in 2 h");
        assert_eq!(format_expires_with(now, now, |s| s), "expired");
        assert_eq!(format_expires_with(now - 5_000, now, |s| s), "expired");

        let es = |k: &'static str| crate::i18n::es_lookup(k).unwrap_or(k);
        assert_eq!(format_expires_with(now + 269_418, now, es), "caduca en 4 min");
        assert_eq!(format_expires_with(now - 1, now, es), "caducado");
    }

    #[test]
    fn pairing_uri_matches_android_parser_contract() {
        let uri = build_pairing_uri("ws://100.88.12.5:7317/ws", "tok_1234567890abcdef");
        assert_eq!(
            uri,
            "potion://pair?url=ws%3A%2F%2F100.88.12.5%3A7317%2Fws&token=tok_1234567890abcdef"
        );
    }

    #[test]
    fn qr_matrix_is_real_iso_qr_with_finder_patterns() {
        let uri = build_pairing_uri("ws://100.88.12.5:7317/ws", "tok_1234567890abcdef");
        let matrix = encode_qr_matrix(&uri).expect("valid QR");
        let n = matrix.len();
        // A ~79-byte URI requires at least QR version 4 (33x33), never the old 21x21 fake hash.
        assert!(n >= 29, "expected real QR size >= 29, got {n}");
        assert!(matrix.iter().all(|row| row.len() == n));
        // Top-left 7x7 finder pattern border is dark, inner 5x5 ring is light, center 3x3 is dark.
        assert!(matrix[0][0] && matrix[0][6] && matrix[6][0] && matrix[6][6]);
        assert!(!matrix[1][1] && !matrix[1][5] && !matrix[5][1]);
        assert!(matrix[3][3]);
        // Exact match with qrcode::QrCode output for the same URI.
        let expected = QrCode::new(uri.as_bytes()).unwrap();
        assert_eq!(n, expected.width());
        for y in 0..n {
            for x in 0..n {
                assert_eq!(matrix[y][x], expected[(x, y)] == QrColor::Dark);
            }
        }
    }
}
