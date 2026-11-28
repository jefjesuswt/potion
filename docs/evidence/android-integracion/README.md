# Plan, clarify y navegador en Android (emulador, build de `main` tras #56 y #60)

Lo probé el 2026-11-27 en `emulator-5556` (folio_api36), contra el hub local (`adb reverse tcp:7317`), con sesiones reales de Kai en Haiku.

1. **Clarify:** las respuestas se marcaron en el formulario (SQLite y Hono), se envió con «Send answers» y el agente respondió con esa elección.
2. **Plan:** llegó la tarjeta «Plan ready for review».
3. **Plan:** la hoja de revisión mostró la v1 y los botones «Request changes» y «Approve».
4. **Plan:** se aprobó desde el teléfono. El plan quedó «Approved» y la sesión pasó a «Working».
5. **Navegador:** en la pestaña Browser se vio en directo la página que había abierto el agente.
6. **Navegador:** un toque en la X del aviso de Wikipedia llegó a la página y el aviso se cerró.

Falta por mejorar: `clarify` devuelve los ids de las opciones (`a`, `b`) y no su texto, así que el agente tuvo que deducir cuál era cuál.
