# Feature: archivo-de-tarjetas

> Contrato común Android + GPUI. Lo usan los verificadores (`verify-feature`).

## Propósito

Las tarjetas en done se archivan solas pasado un plazo (configurable, 7 días por defecto) y también a mano. Salen del tablero y pasan a una vista «Archived», desde donde se ven y se desarchivan (vuelven a done). El barrido corre al arrancar el hub y cada hora: un hub encendido archiva sin reiniciar.

## Archivos

- `hub/src/board/board-service.ts` — `archive`, `unarchive`, `archived`, `sweepArchivable`; `list` no devuelve archivadas.
- `hub/src/protocol/board.ts` — `Card.archivedAt`; `hub/src/protocol/client-messages.ts` — `board.archived`, `card.archive`, `card.unarchive`; versión del protocolo.
- `hub/src/config/config.ts` — `board.archiveAfterDays` (por defecto 7); `hub/src/app.ts` — barrido al arrancar.
- `app/shared/.../protocol/Board.kt` — `archivedAt`, payloads y `Requests`; `app/shared/.../data/BoardRepository.kt` — `archive`, `unarchive`, `archived`.
- `app/ui/.../board/BoardModel.kt` — filtro `Archived`; `BoardScreen.kt`, `BoardRoute.kt`, `CardDetail.kt` — vista y botones.
- `gpui/src/protocol/board.rs`, `board_requests.rs`, `client/board_api.rs`, `state/board_state.rs`, `ui/board/*` — lo mismo en el escritorio.
- tests: `hub/test/board-archive.test.ts`, `app/.../BoardArchiveTest.kt`, `gpui/src/ui/board/board_test.rs`.

## Datos de prueba

- Hub de demo. Tarjeta "Login validates the email" en done hace 8 días (se archiva en el barrido); tarjeta en done de hoy (no se archiva); tarjeta en review (nunca se archiva aunque sea vieja); tarjeta ya archivada (sale en Archived, no en el tablero).

## Estados esperados

| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Tablero sin archivadas | Abrir el tablero con tarjetas archivadas | Las archivadas no salen en ninguna columna |
| 2 | Archive en tarjeta done | Abrir el detalle de una tarjeta en done | Botón «Archive» (`archive_btn`) |
| 3 | Sin Archive fuera de done | Abrir el detalle de una tarjeta en review/verified/in_progress | No hay botón «Archive» |
| 4 | Vista Archived vacía | Filtro «Archived» sin archivadas | `archived_empty`, texto "No archived cards" |
| 5 | Vista Archived con tarjetas | Filtro «Archived» con archivadas | Lista de archivadas (`archived_card_<id>`), sin columnas |
| 6 | Detalle de una archivada | Abrir una archivada | Botón «Unarchive» (`unarchive_btn`), sin «Archive» ni «Mark done» |
| 7 | Unarchive | Pulsar «Unarchive» | La tarjeta vuelve a done y sale en su columna |
| 8 | Barrido a los 7 días | done con `updatedAt` de hace 8 días, plazo 7 | Aparece archivada tras el barrido |
| 9 | Plazo configurable | Plazo 30 días, done de hace 8 días | No se archiva en el barrido |
| 10 | No archiva fuera de done | review/in_progress de hace 30 días | No se archivan en el barrido |

## Fuera de alcance

- Borrar tarjetas definitivamente: archivar no borra, solo oculta del tablero.
- Cambiar el plazo desde la app: solo `config.yaml` en el hub.
- Re-abrir una archivada a otra columna que no sea done: desarchivar siempre vuelve a done.

## Notas de paridad (del FAIL de revisión)

- Con filtro, las columnas vacías se ocultan en los dos clientes (antes GPUI las dejaba).
- Los pills de filtro (All, With verdict, Blocked, Archived) se ven también en el móvil (antes solo en ancho escritorio).
