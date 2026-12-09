# Feature: archivo-de-tarjetas

> Contrato común Android + GPUI. Lo usan los verificadores (`verify-feature`).

## Propósito

Las tarjetas en done se archivan solas pasado un plazo (configurable, 7 días por defecto) y también a mano. Además se pueden descartar a mano tarjetas en blocked o backlog (abandonadas, sin pasar por done), con un motivo opcional. Salen del tablero y pasan a una vista «Archived», desde donde se ven y se desarchivan (vuelven a su estado anterior). El barrido corre al arrancar el hub y cada hora: un hub encendido archiva sin reiniciar.

## Archivos

- `hub/src/board/board-service.ts` — `archive(cardId, reason?)`, `unarchive`, `archived`, `sweepArchivable`; `list` no devuelve archivadas.
- `hub/src/protocol/board.ts` — `Card.archivedAt`, `archivedFrom`, `archiveReason`; `hub/src/protocol/client-messages.ts` — `board.archived`, `card.archive` (con `reason` opcional), `card.unarchive`; versión del protocolo.
- `hub/src/coordinator/tools/board-tools.ts` — herramienta MCP del coordinador `card_archive` (solo done/blocked/backlog, nunca in_progress ni review).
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
| 3 | Sin Archive en curso o verificación | Abrir el detalle de una tarjeta en ready/in_progress/review/verified | No hay botón «Archive» |
| 3b | Archive en bloqueada o backlog | Abrir el detalle de una tarjeta en blocked o backlog | Botón «Archive» (`archive_btn`); al archivar se puede dar un motivo |
| 4 | Vista Archived vacía | Filtro «Archived» sin archivadas | `archived_empty`, texto "No archived cards" |
| 5 | Vista Archived con tarjetas | Filtro «Archived» con archivadas | Lista de archivadas (`archived_card_<id>`), sin columnas; las descartadas (no done) llevan texto "Descartada" (`archived_discarded_<id>`) |
| 6 | Detalle de una archivada | Abrir una archivada | Botón «Unarchive» (`unarchive_btn`), sin «Archive» ni «Mark done»; la descartada enseña su motivo si lo tiene |
| 7 | Unarchive | Pulsar «Unarchive» | La tarjeta vuelve a su estado anterior (done, blocked o backlog) y sale en su columna |
| 8 | Barrido a los 7 días | done con `updatedAt` de hace 8 días, plazo 7 | Aparece archivada tras el barrido |
| 9 | Plazo configurable | Plazo 30 días, done de hace 8 días | No se archiva en el barrido |
| 10 | No archiva fuera de done | review/in_progress de hace 30 días | No se archivan en el barrido |
| 11 | Archivar terminadas | `archive_done_btn` en el tablero (done/verified con PR fusionado) | `archive_confirm` con el conteo; al confirmar salen del tablero; `archive_undo` (10 s) las devuelve |
| 12 | Archivar bloqueadas | `archive_blocked_btn` en el tablero | Igual que 11, solo bloqueadas |
| 13 | Selección múltiple | `board_multiselect` con N marcadas → Archivar | Un solo confirm y un solo deshacer para las N; cada una vuelve a done con «Unarchive» |

## Textos
| en | es |
|---|---|
| Archive done | Archivar terminadas |
| Archive blocked… | Archivar bloqueadas… |
| Archive N done? | ¿Archivar N terminadas? |
| Undo | Deshacer |

## Fuera de alcance

- Borrar tarjetas definitivamente: archivar no borra, solo oculta del tablero.
- Cambiar el plazo desde la app: solo `config.yaml` en el hub.
- Re-abrir una archivada a otra columna que no sea la anterior: desarchivar siempre vuelve a su estado anterior (done, blocked o backlog).
- Botones «Archive»/«Unarchive» en Android y GPUI para bloqueadas y backlog: las apps están congeladas (decisión 0054, UI solo web); los estados 3b, 5 («Descartada») y 6 (motivo) quedan como contrato para la web UI.

## Notas de paridad (del FAIL de revisión)

- Con filtro, las columnas vacías se ocultan en los dos clientes (antes GPUI las dejaba).
- Los pills de filtro (All, With verdict, Blocked, Archived) se ven también en el móvil (antes solo en ancho escritorio).
