# 0028 — Fortalecer repo y convertir fallos en reglas

## Contexto

Las capas 2 y 3 (0024–0027) solo sirven si el repo tiene qué ejecutar. En un repo nuevo o heredado no hay harness, linter ni CI, y montarlos era trabajo manual. Además, la regla de SPEC §13 de subir de capa un error que se repite solo existía en papel.

## Decisión

- **`fs.health {dir}`** (hub, `repo-health.ts`) devuelve el stack y cinco checks:
  - `.potion/harness.json` en la raíz;
  - un linter o formatter conocido, por su archivo de config o, en Gradle, por el plugin;
  - tests (carpeta o script `test`);
  - `docs/features/`;
  - `.github/workflows`.

  Solo mira archivos y no ejecuta nada.
- **"Repo health"** sale en el panel Environment de la sesión.
- **"Harden repo"** crea en Backlog una tarjeta con el encargo concreto de cada hueco para ese stack:
  - probar con `harness_run` y guardar con `harness_save`;
  - no tocar la lógica de producción.
- **"Turn into rule"**, en un veredicto FAIL o en un comentario, crea en Backlog una tarjeta que pide:
  - el check más barato que rompa el build ante ese fallo;
  - conectado al harness;
  - y la prueba de que falla en el caso malo y pasa en el código actual.
- Las tarjetas nacen en Backlog. Se asignan desde el tablero, igual que las demás.

## Consecuencias

- El chequeo sobre el propio Potion marca que faltan linter y CI. Es una deuda real, y la pista para la primera tarjeta "Harden repo".
- Protocolo 0.17.0.

## Verificación en móvil (2026-11-24)

Fases A–C probadas en el Pixel 9, con el hub de demo por red local (`ws://<pc>:7393/ws`; hizo falta abrir el puerto 7393 en el firewall de Windows, perfil Privado). Capturas en `docs/evidence/fase-c/movil/`:
- tablero: resumen de gate de turno "3× in a row";
- detalle: gate fallido con re-run e historial "Previous runs";
- chat: `GateRunCard` y su log, que en pantalla estrecha se abre en la hoja inferior (Terminal);
- Environment: Repo health 0/5 y "Harden repo" caben a 375 dp;
- "Turn into rule" en un FAIL crea la tarjeta (snackbar).

Nada roto en móvil. Diferencia conocida (también en escritorio): el detalle y el chat no muestran "n× in a row"; lo cubre el badge `↻n` de la fase D1.
