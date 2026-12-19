# Tauri dev shell (Web 1.6)

Minimal Tauri v2 window for the single web UI (`docs/web-migration.md` §1.6). It does not
bundle the UI: a local bootstrap page waits for the hub, then loads the web that the hub
serves (`http://127.0.0.1:<port>`). If the local hub is down, the shell starts it with
`hubCommand` or the `potion-hub` in PATH (same rule as GPUI) and waits for its token.

## Run

```bash
cargo run --manifest-path tauri/src-tauri/Cargo.toml
# isolated hub (same data layout as verify-potion-desktop)
cargo run --manifest-path tauri/src-tauri/Cargo.toml -- \
  --potion-home .potion/verify/desktop/home
# explicit endpoint; the token still reaches the web via the bootstrap ?token=
cargo run --manifest-path tauri/src-tauri/Cargo.toml -- \
  --url ws://192.168.0.2:7419/ws --token "$(cat /path/to/token)"
```

Flags mirror `potion-gpui`: `--potion-home`, `--url`, `--token`; an invalid `--url` is an
error (it does not fall back to localhost). `ws(s)://host/ws` is converted to
`http(s)://host`; a bare `host:port` is accepted.

## Bootstrap and connection states

`assets/index.html` shows `connection_status` and `retry_now` while the hub is down
(«Can't reach the hub: connection refused»). It polls the hub WebSocket and navigates to
the hub as soon as it answers, so a hub started after the window recovers without restart.
Once the hub loads, the web's own `ConnectionBanner` covers disconnected/unauthorized.

## Bridge (`docs/web-migration.md` §1.4)

Injected into every page as `window.potionBridge` (initialization script plus a re-inject
on page load, because user scripts do not survive every navigation):

| Field | Here |
|---|---|
| `caps` | local hub: `presence`, `links`, `store`; remote hub: only `links` (no local IPC) |
| `get_token` | local hub: origin-checked command returning the **current** `TokenState` (so a reload after pairing gets the new token); remote hub: pure JS with the boot token |
| `set_token` / `clear_token` | commands; origin-checked, per-hub file `~/.config/potion/web-tokens.json` (`0600`). Remote pairing uses the page's localStorage fallback |
| `set_presence` | Tauri window focus → DOM focus/blur; the web sends `client.presence` |
| `open_link` | Generic `potion://<host>/<id>` → `/<host>/<id>` in the same window: `session` → `/session/<id>`, `task` → `/task/<id>`, legacy `card` → `/card/<id>` (`potion://session/<id>` → `/session/<id>`) |
| `dictate` / `notify` / `pick_files` | reject with the stub's messages (Phase 4.2) |

Token precedence is explicit `--token` → `<POTION_HOME>/token` when the URL is that
home's hub (no `--url`, or the same port) → the paired token for that origin. A home token
is never copied to the store, boot tokens carry `persist=0` (only a user pairing writes
`web-tokens.json`), and the web never falls back to localStorage for a local hub.
`on_navigation` only
allows the configured hub origin (plus `tauri://`), and chat/remote links cannot take the
window away or reach the bridge. The capability still scopes remote IPC to localhost, but
each command also checks that the webview URL is the hub origin.

## Dev packaging

```bash
tauri/scripts/install-desktop.sh            # debug build + ~/.local/share/applications/potion-tauri.desktop
tauri/scripts/install-desktop.sh --release
potion-tauri --uninstall-desktop
```

The entry has an absolute `Exec` (menus do not inherit the shell PATH) and the Potion icon.
Start/Stop/Restart and the Settings services section are `servicios-locales.md` items on
the web (Phase 4.3); this shell only starts the hub when it is missing.

## Tests

```bash
cargo test --manifest-path tauri/src-tauri/Cargo.toml
```

22 tests: CLI/hub resolution, invalid URL, top-level `port:`, bootstrap URL (hub + token + explicit),
token precedence,
token store per origin and `0600`, bridge script, `.desktop` entry. The window itself was
verified with real 1280×820 captures in the card's `.potion/runs/<id>/`.
