# Arreglos antes de la 0.2.0

- **#45:** al aprobar un plan, la sesión vuelve a modo «default» y lo avisa a todos los clientes.
  - Test de hub en `plan-review.test.ts`: falla sin el arreglo y pasa con él.
  - Tests de cliente: `session_status_with_settings_updates_the_mode` (GPUI) y `SessionStatusSettingsTest` (Android).
- **#46:** el aviso de `not_pending` muestra el mensaje del hub. Test: `HubErrorTextTest`.
- **#47:** en el emulador, en una caja de comentario de tarjeta, el teclado muestra la tecla de enviar. Al pulsarla, el comentario «Probando Intro» se publica (capturas).
- **#53:** «1 line added» y «1 línea añadida». Tests: `diff_summary_uses_singular_for_one_line` (GPUI) y `lineCountUsesSingularForOne` (Android).
