# 0025 — Invariantes de arquitectura y el harness de Potion

## Contexto

Con 0024, los gates deciden si una tarjeta entra en review. Faltaba la capa 3 de Lauren Tan: que los errores que se repiten suban a algo que se ejecuta (SPEC §13), y que Potion se verifique a sí mismo con su propio harness. Además, en la UI la verificación determinista y la revisión del agente salían mezcladas.

## Decisión

- **`scripts/invariants.ts`** (con sus tests en `scripts/invariants.test.ts`). Cada fallo dice cómo arreglarlo:
  - archivos de producción de más de 300 líneas (CLAUDE.md). Los que ya pasaban, en `OVERSIZED`, pueden encoger pero no crecer;
  - el manifest de Android conserva INTERNET, ACCESS_LOCAL_NETWORK y la network security config con cleartext (el hub habla `ws://`);
  - un archivo nuevo de UI en `app/ui/src/commonMain` exige tocar un feature map en `docs/features/`.
- **`hub/test/architecture.test.ts`**: `protocol/` solo importa zod; el dominio solo toma tipos de `api/`; `app.ts` solo lo importa `main.ts`.
- **`.potion/harness.json`** del repo: invariantes, typecheck del hub, tests del hub y tests de la app. El resto de `.potion/` sigue ignorado.
- **Shell de los gates**: `run` en cadena va por `sh -c` (o `bash`) si existe, también en Windows (Git Bash); `cmd /c` solo si no hay ninguno. Así un harness sirve en las dos máquinas.
- **UI**: `GateRunCard` ("Gates · deterministic") va en el detalle antes del feedback loop. Los veredictos pasan a "Agent review". La tarjeta del tablero muestra un punto por gate y un resumen. El chat muestra los gates de las tarjetas que lleva esa sesión.

## Consecuencias

- Arreglos de Windows que salieron al correr el harness: `writePrivate` mueve con `REPLACE_EXISTING` (antes no se guardaba un segundo emparejamiento), y el test de `control-android` busca bash en el PATH.
- Partir los archivos de `OVERSIZED` queda pendiente. El ratchet impide que crezcan.
- **2026-12-02:** ya no queda ninguno. Con la auditoría de arquitectura se partieron los últimos (`session-service.ts`, `PotionApp.kt`, `MarkdownParser.kt`, `MarkdownText.kt` ya estaba por debajo) y `OVERSIZED` desapareció: el límite de 300 líneas vale para todos, sin excepciones.
