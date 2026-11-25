# Feature: gpui-shell

## Propósito
Ventana inicial de escritorio en GPUI (`Potion`, 1280×820) que resuelve el hub local o por flags (`--potion-home`, `--url`, `--token`), mantiene la conexión WebSocket con `hello` + `lastSeq`, reporta presencia de foco (`client.presence`) y muestra el estado de conexión.

## Archivos
- `gpui/src/main.rs` — arranque de aplicación GPUI, CLI flags y descubrimiento de hub
- `gpui/src/ui/shell.rs` — `ShellView` con estado de conexión y botón de reintento
- `gpui/src/client/ws.rs` — `HubClient` (reconexion exponencial, correlación `id`/`replyTo`, presencia)
- tests: `gpui/src/launch_test.rs`, `gpui/src/protocol/fixtures_test.rs`, `gpui/src/client/ws_test.rs`

## Datos de prueba
- Hub local descubierto desde `$POTION_HOME` (puerto en `config.yaml` o `7317`, token en `token`) o endpoint explícito vía `--url` / `--token`.
- Fixtures de protocolo en `protocol/examples/*.json`.

## Estados esperados
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Sin emparejar | Arrancar sin `endpoint.json` ni hub local | `connection_status`, texto `"Sin hub emparejado"` |
| 2 | Conectando | Endpoint presente al iniciar conexión | `connection_status`, texto `"Conectando al hub"` |
| 3 | Conectado | `hello` aceptado y `welcome` recibido | `connection_status`, texto `"Conectado (hub v"` |
| 4 | Desconectado | Caída de red o cierre de socket | `connection_status`, texto `"Desconectado:"` y botón `retry_now` (`"Reintentar"`) |
| 5 | Token inválido | El hub responde error `unauthorized` | `connection_status`, texto `"Token rechazado (unauthorized)"` |

## Fuera de alcance
Sidebar, chat, tablero Kanban, terminal PTY y mascotas (fases 1–5 de `docs/gpui-migration.md`).
