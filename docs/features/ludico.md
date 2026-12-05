# Feature: Potion lúdica

## Propósito
Hacer más llevadero el trabajo largo con una capa de juego ligera: reacciones de las mascotas, progreso de lectura, experiencia y niveles por persona, y logros. **Nunca debe robar la atención.** La dirección y los principios están en `docs/decisions/0043-potion-ludica.md`: acompaña sin interrumpir, premia el progreso real, las personas son los personajes y se puede apagar.

Se hace por fases. Cada fase se publica en los dos clientes (Android/Compose y GPUI) antes de empezar la siguiente.

| Fase | Qué | Necesita al hub |
|---|---|---|
| 1 | Reacciones: cada acción importante tiene respuesta | No |
| 2 | Lectura con progreso en `.md` largos | No |
| 3 | Experiencia, nivel y clase por persona | Sí |
| 4 | Logros | Sí |

## Ajuste: modo lúdico
En Ajustes → General → «Playful mode» (`settings_playful_mode`), elección segmentada `Full` / `Subtle` / `Off`. El valor por defecto es `Subtle`. Cada dispositivo guarda el suyo, igual que el tema.

| Modo | Reacciones (fase 1) | Lectura (fase 2) | Exp, nivel y logros (fases 3–4) |
|---|---|---|---|
| Full | Mascota con animación + frase de su clase | Barra, capítulos y premio al final | Visibles, con aviso al subir de nivel o al desbloquear un logro |
| Subtle | Mascota quieta + frase corta | Solo la barra | Visibles en la ficha, sin avisos |
| Off | Confirmación neutra de una línea (`Saved`) | Nada | Ocultos; el hub los sigue contando |

En los tres modos **toda acción de la tabla de reacciones tiene confirmación visible**. Ninguna pasa en silencio.

## Fase 1: reacciones

### Qué es una reacción
Un aviso breve, «chip», en la esquina inferior: en Compose sobre `PotionSnackbar` y en GPUI con el toast existente.
- Lleva la mascota de la persona implicada (o la de Potion si no hay persona), una frase y, en `Full`, una acción de la mascota.
- Dura 2,5 s y no bloquea nada: no es modal, no roba el foco y no suena.
- Si llegan varias seguidas se agrupan: la última sustituye a la anterior y no se apilan más de una.

### Momentos que reaccionan
| Momento | Persona | Acción de mascota (Full) | Frase (en) | Frase (es) |
|---|---|---|---|---|
| Guardar MEMORY.md | La dueña de la memoria | `Nod` | «Got it, I'll remember.» | «Anotado, lo recordaré.» |
| Guardar USER.md | Potion | `Nod` | «Now I know you a bit better.» | «Ahora te conozco un poco mejor.» |
| Aprobar un aprendizaje | La persona | `Jump` | «Learned something new!» | «¡Aprendí algo nuevo!» |
| Aprobar una compactación | La persona | `Celebrate` | «Lighter memory, same wisdom.» | «Memoria más ligera, misma sabiduría.» |
| Rechazar un aprendizaje | La persona | `Sigh` | «Fair enough, forgotten.» | «Vale, olvidado.» |
| Tarjeta pasa a `verified` | El verificador | `Celebrate` | «Verified. Nice work!» | «Verificada. ¡Buen trabajo!» |
| Gates en verde | El dueño de la tarjeta | `Bounce` | «All gates green.» | «Todos los gates en verde.» |
| Gates en rojo | El dueño de la tarjeta | `ShakeHead` | «A gate failed, back to it.» | «Falló un gate, a por ello.» |
| Plan aprobado | La persona de la sesión | `Nod` | «Plan approved, let's go.» | «Plan aprobado, vamos.» |
| Rutina terminada bien | La persona de la rutina | `Bounce` | «Routine done.» | «Rutina hecha.» |
| Guardar una persona | Esa persona | `Spin` | «Looking good.» | «Me veo bien.» |

En modo `Off` la frase es neutra: «Saved», «Approved», «Rejected», «Verified», «Gates passed», «Gates failed», «Plan approved» o «Routine done», con su traducción.

### Voz por clase (roleplay)
La frase de la tabla es la base. En `Full`, cada rol la dice con su voz. Hay una variante por clase y se elige de forma determinista por momento, sin azar en los tests:
- **Coordinador** (estratega): frases de plan. «Noted in the plan.»
- **Worker** (artesano): frases de oficio. «Done and dusted.»
- **Verificador** (guardián): frases de comprobación. «Checked twice.»
- **Revisor** (sabio): frases de criterio. «A wise call.»

Las frases (base, `Off` y una variante por clase) viven en **`protocol/examples/reactions.json`**, la fuente única: GPUI la incluye al compilar y Android comprueba en un test que su tabla coincide. La clase sale del rol de la persona (`coordinador`, `worker`, `verificador`, `revisor`); sin persona (USER.md) o con un rol desconocido se usa la frase base.

### Cuándo salta cada momento
- **Acciones del usuario** (guardar MEMORY.md, USER.md o una persona, aprobar o rechazar un aprendizaje, aprobar un plan): al llegar la respuesta correcta del hub. Si falla, no hay reacción (estado 5).
  - Un aprendizaje con `replaces` no vacío es una **compactación**.
  - Guardar MEMORY.md desde Conocimiento es «Guardar MEMORY.md», no «Guardar una persona».
- **Cambios que avisa el hub**: solo en una transición vista en vivo. Si el cliente no conocía el estado anterior (primera carga), no reacciona.
  - **Tarjeta verificada:** `board.changed` con `status: verified` cuando antes no lo estaba. La persona es la del último veredicto (`by` de tipo sesión); si no hay, Potion.
  - **Gates:** `board.changed` cuyo `gateRun` completo (sin `only`) pasa a `passed` o `failed` desde `running` o desde otra corrida (`startedAt` distinto). La persona es la primera de `assignees`.
  - **Rutina terminada bien:** `routine.changed` con `lastStatus: success` cuando antes no lo era, o con otro `lastRunAt`. La persona es la de la rutina.
- Android aún no está traducido: usa las frases en inglés.

## Estados esperados
De la fase 1. Cada fase añade los suyos aquí cuando se detalle.
| # | Estado | Cómo llegar | Qué debe verse (test tag / texto) |
|---|---|---|---|
| 1 | Reacción Full | Modo `Full`, guardar MEMORY.md de Kai | `reaction_chip` con la mascota de Kai (`reaction_mascot`) haciendo `Nod` y la frase de su clase (`reaction_text`); desaparece a los 2,5 s |

La acción de la mascota se lee en el test así: en Android, la descripción de estado de `reaction_mascot` (`Nod`, o `still` en `Subtle`); en GPUI, el valor de `mascot_activity` dentro de `reaction_mascot` (`reacting:nod`).
| 2 | Reacción Subtle | Modo `Subtle`, mismo paso | `reaction_chip` con la mascota quieta y la frase base «Got it, I'll remember.» |
| 3 | Reacción Off | Modo `Off`, mismo paso | `reaction_chip` sin mascota y con el texto «Saved» |
| 4 | Varias seguidas | Aprobar dos aprendizajes en menos de 2,5 s | Un solo `reaction_chip`, con la última frase |
| 5 | Error | Guardar falla (p. ej. `memory_full`) | No hay reacción alegre. El error se muestra como hoy (banner o texto de error) |
| 6 | Ajuste | Ajustes → General | `settings_playful_mode` con `Full` / `Subtle` / `Off`, por defecto `Subtle`; se mantiene al reiniciar |

## Fase 2: lectura con progreso (resumen)
En los `.md` largos (más de 2 pantallas): planes, artefactos, MEMORY.md y documentos del panel.
- **Barra de lectura** fina arriba (`reading_progress`), que avanza con el scroll.
- **`Full`:** cada `##` cuenta como capítulo y se marca al pasar (`reading_chapter_<n>`). Al llegar al final hay una reacción: «You read it all!» / «¡Lo leíste entero!».
- El estado se recuerda por documento al volver.

Se detallará en esta misma página antes de implementarla.

## Fase 3: experiencia, nivel y clase (resumen)
- **Clase = rol** de la persona: Estratega (coordinador), Artesano (worker), Guardián (verificador), Sabio (revisor). Se ve en su ficha con un icono.
- **La experiencia se gana con trabajo real**, nunca por tiempo ni por clics:
  - tarjeta verificada: +50;
  - gates en verde: +10;
  - aprendizaje aprobado: +15;
  - plan aprobado: +10;
  - rutina terminada: +5.
- **Nivel:** `nivel = 1 + floor(sqrt(exp / 50))`.
- **El hub lleva la cuenta** en un repositorio nuevo, `persona-progress`, con eventos, y la publica con `progress.get` / `progress.changed`. Así el móvil y el escritorio ven lo mismo.
- **Barra de exp** en la ficha de la persona y en la barra lateral (`persona_level_<id>`). En `Full`, al subir de nivel la mascota hace `Celebrate`.

### Roles propios (las clases no son fijas)
Hoy los roles son cuatro y están fijos en el código. Algunos ejemplos:
- `persona_change.rs` (`ROLES`);
- la mascota por rol (`mascot/look.rs`: sombrero y forma);
- el coordinador en debates (`debate-service.ts`) y en la arena (`arena.rs`).

El hub ya lee cualquier `~/.potion/roles/<id>.yaml`, pero los clientes no lo saben. Antes de la fase 3:
- **Crear y editar roles desde la app** (Ajustes → Roles): nombre, contrato, herramientas del hub permitidas y denegadas, y su **clase lúdica**: nombre de clase, icono, sombrero y voz.
- **Los clientes piden los roles al hub** (`roles.list`) en vez de usar una lista fija. La mascota toma sombrero e icono del rol, con un valor por defecto si el rol no los define.
- **Comportamiento por capacidad, no por id.** Lo que hoy depende de `"coordinador"` (coordina el tablero, modera debates, no entra en la arena) pasa a ser una propiedad del rol, por ejemplo `coordinates: true`. Los cuatro roles incluidos siguen viniendo de serie como ejemplos.
- Contrato propio (`docs/features/roles.md`) cuando se diseñe: estados, textos y test tags.

## Fase 4: logros (resumen)
- Hitos discretos que guarda el hub. Ejemplos:
  - primera tarjeta verificada;
  - 10 gates seguidos en verde;
  - memoria compactada sin perder nada;
  - leer 10 documentos enteros;
  - una semana con rutinas sin fallos.
- Sección «Achievements» en Ajustes (`settings_nav_Achievements`): los desbloqueados en color y los pendientes en gris, con su pista.
- Nunca premian estar más tiempo en la app.

## Archivos (fase 1)
- `app/ui/.../components/ReactionChip.kt` — el chip (sobre `PotionSnackbar`).
- `app/ui/.../playful/` — modo lúdico, tabla de reacciones y voz por clase.
- `gpui/src/ui/kit/reaction.rs` — el chip, en la esquina inferior derecha del shell.
- `gpui/src/ui/playful/` — modo (`mode.rs`), elección de la frase (`mod.rs`, lee `reactions.json` al compilar), transiciones del hub (`transitions.rs`) y la reacción en pantalla (`bus.rs`, un `Global` que cualquier vista puede usar).
- `gpui/src/ui/mascot/reactions.rs` — las 7 acciones (`Nod`, `Jump`, `Celebrate`, `Sigh`, `Bounce`, `ShakeHead`, `Spin`) hechas con las animaciones que ya tenía el motor; `mascot_activity` vale `reacting:<acción>`.
- Textos: GPUI en `gpui/src/i18n/es/`.
- Tests: elegir la frase (modo × momento × clase) como función pura en los dos clientes, más un test de vista por estado.

## Fuera de alcance
- Sonidos, notificaciones push lúdicas y cualquier cosa que llame a volver a la app.
- Rankings entre usuarios y monetización.
- Que el juego cambie el comportamiento de los agentes: es solo presentación y contabilidad.
