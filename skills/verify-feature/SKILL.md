---
name: verify-feature
description: Verifica una tarjeta del tablero de Potion contra su feature map y devuelve PASS, FAIL o BLOCKED con evidencia. Úsala cuando una tarjeta está en "review" y te toca verificarla.
---

# verify-feature

1. **Lee la tarjeta** (`board_get`) y su feature map: `docs/features/<feature>.md` en el proyecto. Si no hay feature map, el resultado es **BLOCKED**: "falta docs/features/<feature>.md".
2. **Prepara el entorno** que pide el feature map (cuenta de prueba, datos, rama/worktree del owner).
3. **Reproduce cada estado esperado** del feature map con la herramienta adecuada:
   - app Android → skill `skills/verify-potion-android` (emulador compartido, por test tag);
   - app de escritorio (GPUI) → skill `skills/verify-potion-desktop` (pantalla oculta y puerto de control, por test tag; sin tocar el cursor del usuario);
   - web → `control-glass` (Chrome DevTools);
   - lógica → los tests del proyecto (el que falla primero y luego pasa).
4. **Guarda evidencia** de cada estado (captura, video, salida de test, log) y adjúntala con `evidence_attach`.
5. **Da el veredicto** con `verdict_submit`:
   - **PASS**: todos los estados esperados se cumplen; cita los ids de evidencia.
   - **FAIL**: qué estado falla, cómo reproducirlo y la evidencia.
   - **BLOCKED**: qué te impidió verificar (no reproduce 2 veces, emulador ocupado, falta el feature map…).
6. Nunca verifiques tu propio trabajo, ni des PASS sin evidencia: el tablero lo rechaza.
7. Anota tus decisiones en `.potion/runs/<id-de-tarjeta>/decisions.tsv`, una fila por decisión, con `skills/pstack/skills/show-me-your-work/scripts/log.sh` (formato de `skills/pstack/skills/show-me-your-work`).
