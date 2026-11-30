# Pasada completa con las skills nuevas (2026-11-29)

La pasada se hizo con `verify-potion-desktop` y `verify-potion-android` contra un hub de demo (`seed --turns`: 4 personas, memoria, tablero, rutinas y 4 chats cortos en Haiku). Las 52 capturas están en `manual/public/capturas/` y alimentan el manual.

## Fallos encontrados (sin arreglar en esta PR)
| # | Cliente | Fallo | Cómo verlo |
|---|---|---|---|
| 1 | GPUI | La lista de personas no se refresca cuando otra app (u otro agente) crea una persona: el hub tenía 4 y la barra lateral mostraba 2 hasta reabrir. | `seed` con la app abierta y después `ctl tree` (`Team · 2`) frente a `hub personas.list` |
| 2 | GPUI | Los menús del compositor (modelo y modo de permisos) no se cierran con Escape. | `ctl click permission_mode_btn` y luego `ctl key escape` (`escritorio/14-menu-permisos.png` y la primera toma de 16) |
| 3 | GPUI | Rutinas: «next 1796419800000», el timestamp en crudo. | `escritorio/23-rutinas.png` |
| 4 | GPUI y Android | Rutinas: «weekly 5 17:30» muestra el día de la semana como número. | `escritorio/23-rutinas.png`, `android/09-rutinas.png` |
| 5 | Android | El código en línea dentro de tu burbuja de mensaje sale como un bloque negro sin texto visible. | `android/03-chat-kai.png` («Ejecuta ▇▇▇ con Bash») |
| 6 | Android | La vista previa de las sesiones en la home muestra markdown sin procesar (`**2 commits**`, backticks). | `android/11-buscar.png` y `android/12-nuevo.png` |

## Notas (no son fallos)
- Android: `KEYCODE_ESCAPE` y `BACK` sin teclado abierto equivalen a «atrás». La skill lo documenta.
- Android: si el host está muy cargado, el emulador muestra diálogos «isn't responding» del sistema. La skill los cierra, pero las medidas de tiempo no valen como evidencia en ese estado (`doctor` lo avisa).
