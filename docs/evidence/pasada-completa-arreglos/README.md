# Evidencia: arreglos de la pasada completa

Escritorio (GPUI) con `verify-potion-desktop`, contra un hub aislado.

| Fallo | Captura | Qué se ve |
|---|---|---|
| 1 Personas sin refrescar | `escritorio-1-personas-al-momento.png` | A la izquierda, la barra antes; a la derecha, 1 s después de crear «Luna» desde otro cliente (`persona.save`), sin tocar la app. |
| 2 Escape en menús | `escritorio-2-escape-cierra-menu.png` | Arriba, el menú de permisos abierto; abajo, cerrado tras pulsar Escape. |
| 3 y 4 Rutinas | `escritorio-3-4-rutinas.png` | «Ada · weekly Fri 17:30 / next Fri 17:30» y «Kai · daily 09:00 / next tomorrow 09:00» (antes salía «next 1796419800000» y «weekly 5»). |
| 5 Enter desde el puerto de control | `escritorio-5-enter-envia.png` | `potion-ctl key enter` envía el mensaje y Kai responde. |
| Cola | — | Cubierto por tests: el hub (`hub.test.ts`) y GPUI (`shell_test.rs`, `send_modes_test.rs`). |

Android: ver las capturas `android-*` cuando se haga la pasada en el emulador.
