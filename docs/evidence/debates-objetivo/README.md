# Evidencia: debates con objetivo (0047), hub y escritorio

Contrato: `docs/features/debates.md`. Escritorio (GPUI) manejado con `verify-potion-desktop`, contra un hub aislado con `seed`. Debate real entre Kai (Claude, Sonnet) y Rex (opencode, deepseek), con 4 turnos.

| Estado | Captura | Qué se comprobó |
|---|---|---|
| 1 Formulario | `escritorio-1-formulario.png`, `escritorio-1-moderador-legible.png` | Tipo «Choose between options», pregunta, dos opciones, participantes, moderador y tope de turnos. «Start debate» se activa cuando todo es válido. |
| 2–4 En marcha y propuesta | `escritorio-4-propuesta.png` | Al agotarse los turnos, Kai (el moderador) redactó el resultado en JSON válido: gana SQLite, con 5 motivos y PostgreSQL descartado. La lista muestra «Result ready». |
| 6 Aprobado | `escritorio-6-aprobado.png` | «Approve» → «Choice saved» y `outcome.applied = {saved: true}` en el hub. Tras reiniciar la app, sigue aprobado. |

Encontrado y arreglado en la pasada:
- Con un debate abierto, «+» → «New debate» abría el debate de debajo: el menú no tapaba los clics. Ahora `popover_card` hace `occlude()`, lo que vale para todos los menús, y hay un test que falla sin el arreglo.
- El texto de un segmento con icono no se leía cuando estaba elegido (el moderador «Kai» salía en blanco sobre blanco). Lo arreglé en `segment()` del kit.

Los tipos `decision` (escribe `docs/decisions/NNNN-*.md`) y `cards` (crea tarjetas en el Backlog) están cubiertos por los tests del hub (`hub/test/debate-outcome.test.ts`).
Android (tarea 31) queda pendiente.
