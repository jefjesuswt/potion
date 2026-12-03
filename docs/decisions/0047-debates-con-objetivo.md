# 0047 · Debates con objetivo y resultado

## Contexto
Los debates de 0021 ponen a varias personas a discutir por rondas hasta que pasan, se acaban los turnos o los cierras tú. Verlas debatir entretiene, pero al terminar no queda nada que se pueda usar: la conclusión está repartida en los turnos. SPEC §20 lo marca como importante: un debate empieza con un **objetivo** y termina con un **resultado** utilizable, que tú apruebas o descartas como una propuesta de memoria.

## Decisión
1. **Todo debate tiene un objetivo** (`goal`), elegido al abrirlo:

   | Tipo (`goal.kind`) | Pregunta | Resultado al aprobar |
   |---|---|---|
   | `choose` | «¿A o B?» con 2 a 5 opciones escritas por ti | La opción ganadora con sus motivos y lo que se descarta. Queda guardada en el debate y, si hay proyecto, se puede convertir en tarjeta. |
   | `decision` | Una decisión de diseño | Un borrador de decisión con el formato de `docs/decisions/` (contexto, decisión, consecuencias). Al aprobar se escribe `docs/decisions/NNNN-<slug>.md` en la carpeta del proyecto, **sin commit**. |
   | `cards` | «¿Qué hay que hacer para X?» | De 1 a 8 tarjetas (título y cuerpo con criterio de aceptación). Al aprobar, entran en el Backlog del tablero del proyecto. |
   | `risks` | «¿Qué puede salir mal con X?» | Una lista de riesgos y preguntas abiertas, cada uno con su gravedad y su mitigación. Al aprobar, se guarda y se puede pasar a tarjetas una a una. |

   `decision` y `cards` exigen carpeta de proyecto.
2. **El objetivo guía la conversación.**
   - El prompt de apertura lo pone por delante del tema: cada aportación tiene que acercar el grupo al resultado.
   - El coordinador (si está) cierra con `[CLOSE]` cuando el resultado ya se puede redactar.
   - La regla de los pases no cambia.
3. **Al cerrarse, alguien redacta el resultado.**
   - Lo redacta el **moderador**: el coordinador si está en el grupo, si no la persona que tú elijas al abrir (por defecto, la primera).
   - Lo hace en su propia sesión, con un prompt que pide **JSON con el esquema del tipo**. El hub lo valida.
   - Si el JSON no vale, el hub lo reintenta una vez con el error. Si vuelve a fallar, el resultado queda en `failed` con el texto crudo, y puedes pedir otra redacción.
   - No se redacta si el debate se cerró por `error` o `interrupted`, o si lo cerraste tú con «Close without result».
4. **Tú decides.** El resultado es una propuesta (`outcome.status`):
   - empieza en `drafting` y pasa a `proposed`;
   - de ahí a `approved` o `discarded`, y a `failed` si no hubo redacción válida.

   Puedes editar el borrador antes de aprobar. Aprobar **aplica** el resultado (escribe el archivo de decisión o crea las tarjetas) y guarda qué se aplicó: la ruta o los ids de las tarjetas.
5. **El resultado se guarda con el debate** (`DebateRepository`, SQLite). Un resultado pendiente de aprobar sigue ahí tras reiniciar el hub. Si el hub se reinicia mientras se redacta, el resultado queda en `failed` y se puede pedir otra redacción.

## Consecuencias
- **Protocolo:**
  - `debate.start` gana `goal` (obligatorio) y `moderatorId?`;
  - `Debate` gana `goal`, `moderatorId` y `outcome`;
  - peticiones nuevas `debate.outcome.update` (editar el borrador), `debate.outcome.resolve {approve|discard}` y `debate.outcome.redraft`;
  - `debate.close` gana `withOutcome` (por defecto `true`).
- **Clientes:**
  - el formulario de «New debate» pide el tipo, la pregunta y, según el tipo, las opciones o la carpeta;
  - la sala muestra el objetivo arriba y, al cerrar, la tarjeta del resultado con «Approve», «Edit» y «Discard».
- **Lúdico (0043):** un debate aprobado cuenta como logro del grupo. Eso queda para el contrato lúdico.
- **Contrato de pantallas:** `docs/features/debates.md`.
