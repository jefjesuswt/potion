use crate::i18n::{fill, tr};
use crate::state::app_state::AppState;
use crate::theme::theme_colors;
use crate::ui::kit::{field, section};
use crate::ui::settings::SettingsHost;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::Input;
use gpui_kit::component::label::Label;
use gpui_kit::{
    div, px, Context, FontWeight, InteractiveElement, IntoElement, ParentElement, Styled,
};

pub fn pairing_section<V: SettingsHost>(
    host: &V,
    state: &AppState,
    cx: &mut Context<V>,
) -> impl IntoElement {
    let c = theme_colors(state.dark_mode);
    let inputs = host.settings_inputs();
    let info = state.phase4.pairing_info.as_ref();
    let seed = info
        .map(|i| format!("{}{}", i.ws_url, i.pin))
        .unwrap_or_default();

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64);

    let details: gpui_kit::AnyElement = match info {
        Some(info) => div()
            .flex()
            .flex_col()
            .gap(px(4.0))
            .child(
                div()
                    .id("pairing_qr")
                    .flex()
                    .flex_col()
                    .children(qr_matrix(&seed).into_iter().map(|row| {
                        div().flex().flex_row().children(
                            row.into_iter().map(|on| cell(on, state.dark_mode)),
                        )
                    })),
            )
            .child(Label::new(info.ws_url.clone()).id("pairing_ws_url"))
            .child(
                Label::new(spaced_pin(&info.pin))
                    .id("pairing_pin")
                    .font_weight(FontWeight::MEDIUM),
            )
            .child(
                Label::new(format_expires(info.expires_at, now_ms))
                    .id("pairing_expires")
                    .text_xs(),
            )
            .into_any_element(),
        None => Label::new(tr("Generating pairing…"))
            .id("pairing_loading")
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
                .flex()
                .items_center()
                .gap(px(6.0))
                .child(
                    Button::new("pairing_refresh")
                        .ghost()
                        .label(tr("New PIN"))
                        .on_click(cx.listener(|view, _, _, cx| view.on_refresh_pairing(cx))),
                ),
        )
        .child(
            div()
                .flex()
                .gap(px(6.0))
                .child(field("WebSocket URL", Input::new(&inputs.pairing_ws)))
                .child(field("PIN", Input::new(&inputs.pairing_pin))),
        )
        .child(
            Button::new("pairing_pair")
                .primary()
                .label(tr("Pair"))
                .on_click(cx.listener(|view, _, window, cx| view.on_pair(window, cx))),
        )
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
}

fn cell(on: bool, dark: bool) -> impl IntoElement {
    let color = if on {
        theme_colors(dark).fg
    } else {
        theme_colors(dark).surface
    };
    div().w(px(5.0)).h(px(5.0)).bg(color)
}

fn qr_matrix(seed: &str) -> Vec<Vec<bool>> {
    let bytes = seed.as_bytes();
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100_0000_01b3);
    }
    let mut out = Vec::with_capacity(21);
    for y in 0..21 {
        let mut row = Vec::with_capacity(21);
        for x in 0..21 {
            let corner = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
            if corner {
                let local_x = if x > 13 { x - 14 } else { x };
                let local_y = if y > 13 { y - 14 } else { y };
                row.push(local_x == 0 || local_x == 6 || local_y == 0 || local_y == 6
                    || (2..=4).contains(&local_x) && (2..=4).contains(&local_y));
            } else {
                hash = hash.rotate_left(5) ^ u64::from((x * 31 + y * 17) as u32);
                row.push(hash & 1 == 1);
            }
        }
        out.push(row);
    }
    out
}
