# Tauri dev shell (Web 1.6)

Minimal Tauri v2 window for the single web UI (`docs/web-migration.md` §1.6). It does not
bundle the UI: the window loads the web that the hub serves on the same machine
(`http://127.0.0.1:<port>`), so chat, board and connection states are the web's own.

## Run

```bash
# against the local hub (~/.potion, port from config.yaml or 7317)
cargo run --manifest-path tauri/src-tauri/Cargo.toml

# isolated hub (same data as verify-potion-desktop) or an explicit endpoint
cargo run --manifest-path tauri/src-tauri/Cargo.toml -- \
  --potion-home .potion/verify/desktop/home
cargo run --manifest-path tauri/src-tauri/Cargo.toml -- \
  --url ws://127.0.0.1:7419/ws --token "$(cat .potion/verify/desktop/home/token)"
```

Flags mirror `potion-gpui`: `--potion-home`, `--url`, `--token`. The origin converts
`ws(s)://host/ws` to `http(s)://host`; a bare `host:port` is accepted too.

## Dev packaging

```bash
tauri/scripts/install-desktop.sh            # debug build + ~/.local/share/applications/potion-tauri.desktop
tauri/scripts/install-desktop.sh --release  # release build
potion-tauri --uninstall-desktop            # remove the entry and icon
```

The entry has an absolute `Exec` (menus do not inherit the shell PATH) and the Potion icon.
The hub is **not** started by this shell yet (that is `servicios-locales.md` on the web,
Phase 4.3); start it yourself or point the app at a running one.

## Bridge (`docs/web-migration.md` §1.4)

Injected before the page parses as `window.potionBridge`:

| Field | Here |
|---|---|
| `caps` | `presence`, `links`, `store` |
| `get_token` / `set_token` / `clear_token` | `~/.config/potion/web-token`, mode `0600` |
| `set_presence` | Tauri window focus → DOM focus/blur; the web sends `client.presence` |
| `open_link` | `potion://session/<id>` → `/session/<id>` in the same window |
| `dictate` / `notify` / `pick_files` | reject with the stub's message (Phase 4.2) |

Remote IPC is scoped to `http://127.0.0.1/*` and `http://localhost/*` in
`capabilities/potion-bridge.json`; the four commands are declared in `build.rs` so the
capability can grant exactly those.

## Tests

```bash
cargo test --manifest-path tauri/src-tauri/Cargo.toml
```

Covers CLI/hub resolution, token store (roundtrip and `0600`), the injected bridge script
and the `.desktop` entry. The window itself is verified with screenshots on the hidden
Hyprland screen (evidence in the card's `.potion/runs/<id>/`).
