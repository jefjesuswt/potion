# 0020 — Portada del móvil como Grok Bot y personas editables desde la app

Fecha: 2026-11-23. Estado: aceptada.

## Contexto

En el móvil, la barra inferior con su globo de "2" se veía mal. Y la lista por personas desplegables no aprovechaba las mascotas. Los ajustes del móvil eran una lista que mandaba a otra pantalla, y su portada se sentía vacía. Las personas solo se podían cambiar editando `persona.yaml` a mano.

## Decisión

### Portada del móvil (`sessions/MobileHome.kt`)
- **Arriba**, botones redondos:
  - **☰**: abre un menú desplegable (`NavMenu`) con Board, Permissions, Evals, Skills & MCP y Settings. Los contadores van en texto, sin globo. Se probó un cajón lateral, pero para cinco opciones sobraba;
  - **la lupa**: se alarga hasta ser la barra de búsqueda (animación de ancho), y la ✕ la encoge;
  - **"+"**: crea una persona.
- **Debajo**, una fila de mascotas grandes:
  - tocar una abre un chat nuevo con esa persona;
  - mantenerla pulsada abre su editor.
- **Luego**, todas las sesiones, la más reciente primero, con la hora.
- El escritorio sigue con el sidebar. Tocar una persona pliega o despliega sus sesiones, y la primera fila es "+ New session".

### Editor de personas (`persona/PersonaEditor.kt`)
Es una hoja, como "Create New Bot" de Grok:
- arriba, la mascota y el nombre; luego la forma (las 16) y el color;
- después, todo lo de la persona: rol, runtime, modelo (los de su runtime), esfuerzo, modo de permisos, agente de opencode, máximo de turnos y herramientas permitidas o negadas;
- su personalidad (`soul.md`) y su memoria (`MEMORY.md`).

El hub lo sirve con dos mensajes (protocolo 0.10.0):
- `persona.get` devuelve el perfil completo;
- `persona.save {profile, create}` escribe `persona.yaml`, `soul.md` y `memory/MEMORY.md`.

`persona.yaml` gana el campo opcional `shape`. Sin él, la forma sale del rol, como antes. El id de una persona nueva sale de su nombre ("Lía Pérez" → `lia-perez`).

### Ajustes
- "Models & effort" se quita: el modelo y el esfuerzo se eligen en el chat y en el editor de la persona.
- En el móvil, Settings es una sola página con todas las secciones seguidas. Personas no sale ahí: se editan desde su mascota.

## Verificación

- `hub/test/changes.test.ts`:
  - crear, leer y reescribir una persona;
  - crear dos veces el mismo id falla;
  - una persona desconocida da `not_found`.
- `UiLogicTest`: el id de una persona nueva sale de su nombre.
- En el Pixel:
  - la lupa se alarga;
  - el menú se despliega bajo ☰;
  - mantener pulsado a Kai abre su perfil real;
  - cambiarle la forma a nube y guardar reescribe su `persona.yaml`, y la mascota cambia en la lista.

## Pendiente

- Al guardar, `persona.yaml` se reescribe entero y los comentarios a mano se pierden.
- Solo recarga la lista la app que guarda: los demás clientes ven el cambio al reconectar (no hay evento `personas.changed`).
- Faltan:
  - un mismo estilo para tablero, permisos y ajustes, con transiciones animadas entre pantallas;
  - borrar personas;
  - en el escritorio, abrir el editor desde una persona existente (hoy solo el "+" crea).
- Reflejar en la UI las ideas de poteto (feature map, control-glass, feedback loop).

## Añadido: memoria con tope, USER.md y personas desde el coordinador

### Topes
- `MEMORY.md` de cada persona: máximo **2200** caracteres. Es la memoria entera, una línea por recuerdo; los detalles largos, en archivos aparte enlazados.
- `USER.md` (en la carpeta de Potion): perfil del usuario, sus preferencias y hábitos. Lo **comparten todas** las personas. Máximo **1375** caracteres.
- Los topes los valida el protocolo (`persona.save`, `user.save`), así que valen igual para la app y para los agentes.
- Ambos van **enteros en el prompt**, con lo que ocupan ("MEMORY.md: 812/2200"). La idea es que la persona borre o resuma lo menos útil para que quepa lo nuevo.

### Herramientas del hub
- Todos los roles:
  - `memory_write`: reescribe su propio MEMORY.md;
  - `user_profile_write`: reescribe USER.md.
- El coordinador, además:
  - `persona_get` y `persona_save`: crea personas y edita cualquiera, también la suya (personalidad, herramientas permitidas y negadas, modelo, memoria);
  - su contrato dice cuándo hacerlo: cuando el usuario lo pide o cuando un fallo se repite por cómo está definida una persona.

### App
- Ajustes → **You**: edita USER.md, con contador.
- El campo de memoria del editor de personas no deja pasar de 2200 y también lleva contador.
- `LabeledField` queda en `components/` con tope opcional y lo usan los dos.

### Verificación
`hub/test/coordinator.test.ts`:
- `memory_write` guarda y rechaza 2201 caracteres;
- la memoria sale en el prompt con su uso;
- USER.md se guarda desde la app y con la herramienta, rechaza 1376 caracteres y lo ve otra persona;
- el coordinador crea una persona y edita su propio soul y sus herramientas.

En el Pixel: Ajustes → You → escribir → Save deja el texto en `USER.md` del hub.

### Pendiente
- Las personas de opencode (Rex) no tienen herramientas del hub. Editan los archivos directamente y el tope solo se les pide en el prompt.

## Estilo unificado (diseño "Potion unified")

- Componentes comunes en `components/Surfaces.kt`: `CircleButton` (44 dp), `ScreenHeader` (atrás redondo + título grande), `SectionLabel`, `GroupCard` (surface, 20 dp), `StatusPill` (estados en texto, nunca números sueltos) y `BottomAction` (píldora blanca abajo). `Page`/`PageSection`/`SettingRow` los usan, así Settings, Permissions, Evals y Skills cambian a la vez; `SegmentChip` sin seleccionar va sobre surface2.
- Móvil: las pantallas entran por la derecha (260 ms) y la de debajo se desplaza un 30 % y se oscurece (`AnimatedContent` en `PotionApp`).
- Tablero: en el móvil, pestañas por columna con su número y lista de tarjetas; en escritorio siguen las columnas con arrastrar. Cada tarjeta muestra estado, feature map, dueño y el resumen del loop (`loopSummary`).
- Detalle: FEEDBACK LOOP (Build → Verify → Review → Done, `loopSteps`, con el historial de intentos), FEATURE MAP, evidencia en rejilla y "Mark done" cuando está Verified.
- Límite: los estados del feature map no viajan aún en el protocolo; la tarjeta lista cómo se comprobó (tipos de evidencia). Hace falta que el hub lea `docs/features/*.md`.
- Permisos: una tarjeta por petición (mascota, "X wants to use …", sesión, comando en mono, Allow / Always / Deny). La misma tarjeta sale en el chat.
- Portada sin menú desplegable: arriba a la izquierda, tú (abre Settings); bajo las mascotas, lo que te espera en píldoras (`AttentionStrip`: Board con "N to confirm", Permissions solo si alguien espera). Evals y Skills & MCP viven dentro de Settings.
