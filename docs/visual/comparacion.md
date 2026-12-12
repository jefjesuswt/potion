# Comparación visual Compose ↔ Web (J1–J5)

Formato fijo de las tarjetas J1–J5: una fila por pareja, **misma pantalla, mismo
tema, mismo dispositivo y mismo estado**; cada captura sale en una sola pareja.
Compose en `compose/` (emulador, 1080×2400 y 1600×2560); web en
`web/<pantalla>-<light|dark>-<phone|tablet>.png`, capturas de Playwright de la
web real servida por un hub de prueba con los mismos datos (Ada, Kai, Vera y Rex;
«Contar commits», «Qué verificamos» esperando permiso y «De qué va demo-app»;
una tarea de agente parada). Teléfono 412×915 @2.625 y tableta 800×1280 @2, con
movimiento reducido. Se regeneran con
`cd web && bun run build && VISUAL_UPDATE=1 bunx playwright test e2e/visual-j1.spec.ts`
(sin `VISUAL_UPDATE=1`, como en el gate, van a `web/test-results/visual/` y el
árbol de trabajo queda limpio)
(datos en `web/e2e/visual/compose-hub.ts`, reutilizable por J2–J5).

Lo que no puede coincidir nunca y no se cuenta como diferencia: la barra de
estado y la barra de gestos de Android (la web empieza arriba del todo) y la
hora relativa exacta.

Aviso sobre las referencias: las capturas Compose `*-light-*` se tomaron con el
emulador en oscuro (tarjeta c987cf2a del backlog). En las parejas «light» la web
sí sale en claro; se compara estructura, medidas y tipografía, no el color de fondo.

La pasada anterior (tarjeta c02c) queda como histórico en
`web-c02c/comparacion-c02c.md`.

## J1 · Portada (`home-*`) y shell

| Pareja | Compose | Web | Diferencias que quedan |
|---|---|---|---|
| home · light · phone | <img src="compose/home-light-phone.png" width="240"> | <img src="web/home-light-phone.png" width="240"> | Faltan los botones redondos de Routines y Artifacts (la web aún no tiene esas pantallas; no se ponen botones muertos). Referencia en oscuro (ver aviso). |
| home · dark · phone | <img src="compose/home-dark-phone.png" width="240"> | <img src="web/home-dark-phone.png" width="240"> | Faltan Routines y Artifacts en la cabecera. Ninguna otra visible. |
| home · light · tablet | <img src="compose/home-light-tablet.png" width="240"> | <img src="web/home-light-tablet.png" width="240"> | Faltan Routines y Artifacts. Las vistas previas de Compose en tableta son de otra conversación (sus datos cambiaron entre capturas); la web usa los del teléfono. Referencia en oscuro. |
| home · dark · tablet | <img src="compose/home-dark-tablet.png" width="240"> | <img src="web/home-dark-tablet.png" width="240"> | Faltan Routines y Artifacts; vistas previas como en la fila anterior. Ninguna otra visible. |

Shell: a 412 y 800 px Compose usa `PhoneLayout` (corte en 840 dp,
`PotionApp.kt:81`), así que el shell en teléfono y tableta **es** la portada de
arriba: sin barra de enlaces ni cajas con borde; cada pantalla entra a pantalla
completa con su cabecera de atrás redondo y título (`ScreenHeader`, como
`Header.kt`). Desde 840 px sale la barra lateral (`WideLayout` + `SidebarNav`).
Compose no tiene capturas de escritorio, así que esas van como evidencia extra
de la tarjeta, sin pareja (`.potion/runs/8a618ca3…/shell-*.png`).

Qué cambió en la base (para J2–J5):
- Kit: `Icon` (los iconos de `Icons.kt`), `Mascot` + `personaLook` (formas y
  ojos del SPEC único de `design/mascots`, sombreros de `MascotOutfit.kt`,
  estrella del coordinador, aviso de permiso), `Menu`/`Select` (sin `<select>`
  nativo), `SegmentChip`, `ScreenHeader`.
- Tema: Inter sin redondeo de avances (`text-rendering: geometricPrecision`, en
  controles también): el texto medía un 6 % más que en Compose.
