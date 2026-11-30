# Evidencia — auditoría de capas (0044)

Generada en Windows 11 el 2026-12-01, rama `fix/auditoria-capas`.

| Archivo | Qué prueba |
|---|---|
| `gates-windows.log` | `run-gates.ts` con los 7 gates del harness (invariants, hub typecheck, hub tests, app tests, gpui tests, e2e hub smoke, e2e board): 7/7 en verde. |
| `gpui-tests-windows.log` | `cargo test` de GPUI: 130/130, incluido `fixtures_test` con el `board.json` nuevo. |
| `fuzz-hub-10000.log` | Fuzz de reglas de la tarjeta, veredictos en un tablero real, `parseReview` y arena (`FUZZ_RUNS=10000`, 133 960 aserciones). |
| `fuzz-scripts-10000.log` | Fuzz de `version.ts` con LF/CRLF mezclados y de `checkFeatureMap` (`FUZZ_RUNS=10000`, 64 696 aserciones). |
| `1-tablero.png`, `2-guardrail-needs_pass.png`, `5c-veredicto-pass.png` | Capturas de la e2e del tablero (hub real + app de escritorio) tras los cambios. |
| `compose-0-tablero.png` … `compose-4-arena-uno.png` | App Compose contra un hub real (runtime falso) con los estados nuevos sembrados, navegando por texto con `runComposeUiTest`. Un PASS sin harness y un PASS sin captura en una tarjeta con feature map se quedan en Review con su comentario. La arena sin ningún intento en verde dice «no attempt passed the gates»; con uno solo, «only Nova passed the gates», y el rojo sale «not judged». |
| `gpui-0-roles-en-ingles.png` | GPUI contra el mismo hub: roles en inglés (Coordinator, Verifier, Reviewer) y sin estado bajo «Menu». |
| `gpui-1-sin-hub-en-ingles.png` | GPUI sin hub en un Windows en español: el aviso sobre el contenido dice «connection refused» (antes, el texto de Windows en español) y el pie «Menu» no lleva estado. |
| `gpui-2-arena-uno.png`, `gpui-3-arena-ninguno.png` | GPUI: las mismas dos arenas, con «only Nova passed the gates» y «no attempt passed the gates», sin «The judge didn't answer». |

Pendiente visto en las capturas (anterior a 0044):
1. El comentario del hub sale firmado «You»: el hub escribe como `{kind: "human"}`, igual que ya hacía `GateService`. Pide un actor `hub` en el protocolo.
2. La tira de una tarjeta sin harness marca «Gates» en verde, y el feedback loop marca Review como hecho aunque el PASS no movió la tarjeta.

Mutaciones comprobadas a mano (romper la regla y ver que el fuzz falla): `gateWaived` para cualquiera, sin chequeo de captura con feature map, arena que juzga intentos rojos, `parseReview` con ids ajenos, `version.ts` sin normalizar CRLF y `checkFeatureMap` sin feature. Las 6 fallaron.

GPUI no compilaba en Windows antes de estos cambios (`std::os::unix` en `hub_binary.rs`, y una regla de tipografía que comparaba rutas con `/`). Se arregló para poder correr su gate aquí. Tras los arreglos de la arena, la conexión y los roles, `cargo test` da 131/131 (el log es de la primera pasada).
