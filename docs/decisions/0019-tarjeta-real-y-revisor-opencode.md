# 0019 — Fase 4 cerrada: una tarjeta real de la app y el revisor de opencode

Fecha: 2026-11-23. Estado: aceptada.

## Contexto

A la fase 4 (0009) le faltaba su criterio principal: una tarjeta real de la app que pase con video y capturas. Además, el revisor de opencode (Rex) no podía dar veredicto sobre una tarjeta, porque opencode no tiene las herramientas del hub.

## La ejecución

Tarjeta: «El menú de modelos se abre en el elegido» (pendiente de 0018). Feature map: `docs/features/menu-modelo-elegido.md`. La hicieron los agentes de Potion contra el hub de demo:

1. **Ada** (coordinadora, haiku) creó la tarjeta, la asignó y lanzó a **Kai** en un worktree.
2. **Kai** (worker, haiku):
   - escribió primero un test que falla (`menuAbreEnElModeloElegido`) y luego el cambio: `MenuOption` desplaza a la vista la opción elegida al abrirse el menú;
   - compiló la APK, la instaló en el Pixel y grabó video y capturas con `control-android`;
   - adjuntó 6 evidencias y pasó la tarjeta a review.
3. Ada pidió la revisión con `card_review` a **Rex** (opencode, `deepseek-v4.1-flash-free`). Rex dio **PASS** con motivo y evidencias, y la tarjeta pasó sola a Verified.

Coste: unos $0.31 de Claude (Kai $0.26, Ada $0.05) y $0 de opencode.

Evidencia en `docs/evidence/fase-4/`:
- video `estado2-reabrir-menu.mp4`;
- capturas de los estados 2 y 3;
- `test-antes.log` (falla) y `test-despues.log` (pasa).

## Decisión

### `card.review`: el hub pide la revisión y registra el veredicto
- Lo pueden pedir la app ("Ask for review…" en una tarjeta en Review) o el coordinador (`card_review`).
- `CardReview` lanza una sesión normal del revisor, visible en la app. Al terminar cada turno, saca de su respuesta el último JSON `{"verdict","reason","evidenceIds"}` y lo registra como veredicto **de su sesión**. Así la regla "PASS de alguien que no es el owner" sigue valiendo.
- Si no hay JSON, deja un comentario y espera al siguiente turno. Si el revisor tiene herramientas y ya dio el veredicto él mismo, no lo duplica.
- Las evidencias que nombra y no son de la tarjeta se descartan. Si no nombra ninguna válida, se apoya en todas.
- Para extraer el JSON se reutiliza `jsonObjects` del eval, sacado a `shared/json-objects.ts`.

### El revisor no necesita herramientas: el material va en el prompt
Lo encontró la ejecución real. Rex no podía leer la evidencia por dos motivos:
- primero revisaba en la carpeta del proyecto, y la evidencia está en el worktree del autor;
- opencode, sin nadie que conteste, trata cualquier "ask" como rechazo, y un rechazo **corta el turno sin respuesta**.

Arreglo:
- La revisión corre en la carpeta de la sesión owner (su worktree).
- `reviewMaterial` mete en el prompt:
  - el feature map;
  - el diff del autor frente a HEAD (sin `.potion/`);
  - el contenido de la evidencia de texto (principio y final, con tope);
  - de imágenes y videos, solo nombre y tamaño.

### Agente `revisor` de opencode, de solo lectura
- Está en `.opencode/agent/revisor.md`.
- Todo `deny` salvo read, glob, grep y list. Los `.env` también son `deny`.
- `external_directory: allow`, porque la ruta corta de Windows (`IGEMAS~1`) cuenta como "fuera".
- Un `deny` devuelve error al modelo pero no corta el turno, como sí hace un "ask" rechazado.
- Sin `bash`: el plugin opencode-snip reescribe los comandos y una lista de comandos permitidos deja de coincidir.
- El agente `plan` no servía: tiene `"*": allow`, así que `bash` estaba permitido.
- Rex usa `agent: revisor` y `permissionMode: auto` (`--auto`), para que nada que pregunte corte el turno.

### Lo que el coordinador y el worker saben por su rol
El primer encargo a Ada tuvo que explicarle el feature map, las skills, dónde va la evidencia y que la revisión la pide ella. Eso es su trabajo: ahora está en los contratos.
- `roles/coordinador.yaml`:
  - dónde están los feature maps;
  - qué lleva el brief: id de la tarjeta, feature map y skill, sin explicarle el rol;
  - qué skills hay;
  - `card_review` al llegar a review.
- `roles/worker.yaml`:
  - leer el feature map;
  - `control-android` si se ve en Android;
  - la evidencia en `.potion/runs/<tarjeta>/`, con un test que falle antes;
  - el recorrido ready → in_progress → review.

## Verificación

- **`hub/test/board.test.ts`**:
  - Rex recibe el prompt sin herramientas del hub y con el contenido de la evidencia;
  - revisa en el worktree del autor;
  - una respuesta sin formato deja un comentario y, al insistir, el PASS verifica la tarjeta;
  - solo tarjetas en review;
  - un FAIL la devuelve a en curso.
- **`UiLogicTest`**: a quién se ofrece la revisión (`reviewers`).
- El agente `revisor` probado con opencode real: lee, no escribe, y la herramienta negada no corta el turno.
- Toda la app en verde con el cambio de Kai (`ComposerTest` 3/3, `EnvironmentPickerTest`, tablero).

## Pendiente

- **Done** lo marca el humano (regla del tablero).
- `CardReview` guarda en memoria qué sesiones son revisiones: si el hub se reinicia a mitad de una, el veredicto se da a mano.
- Permisos de lectura de Kai en Windows: Claude Code pedía permiso para leer archivos de su propio worktree (ruta corta `IGEMAS~1`). Mientras tanto, se aprueban en la app.
- El permiso para usar un teléfono físico aún va en el feature map: falta un sitio en la configuración.
- El agente `revisor` vive en este repo: en otro proyecto, Rex no lo encontraría.
- Ver el razonamiento de los modelos que lo exponen (opencode): para más adelante.
