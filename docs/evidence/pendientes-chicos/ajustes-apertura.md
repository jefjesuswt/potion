# Apertura de Ajustes en Android (emulador folio_api36, sin GPU)

Tres aperturas por APK, 4 s después de tocar Ajustes. `skipped` es la suma de «Skipped N frames» de Choreographer; el percentil sale de `dumpsys gfxinfo`. En reposo, el emulador no salta frames (p50 150 ms en los dos APK).

| APK | skipped (3 aperturas) | p90 |
|---|---|---|
| main (`fa4c30a`) | 287 · 208 · 196 | 1450 · 1300 · 1250 ms |
| esta rama | 0 · 42 · 41 | 250 · 200 · 250 ms |

Captura: `android-pista-fila-resaltada.png`, con la fila de Rex desplegada y la pista de la barra visible.
