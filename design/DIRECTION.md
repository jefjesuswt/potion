# Potion — dirección de diseño

> Encargo para el prototipo de UI (open-design): móvil (Android) y escritorio (Linux), misma app en Compose Multiplatform + Material 3.
> Complementa a [docs/UI-BRIEF.md](../docs/UI-BRIEF.md), que lista pantallas, estados y datos. Este documento fija **el estilo y el modelo de interacción**.
> Referencias en `design/references/`: Claude Code desktop (1–7) y Grok Bot (8–18). Inspiración, no copia: la identidad visual de Potion (mascotas, color, nombre) es propia.

## 1. La esencia en una frase

**Un equipo de agentes que se siente como un chat con compañeros, y que trabaja como un IDE.**
De Grok Bot tomamos la calidez: cada agente es un personaje con cara, se le escribe como a una persona y vuelve con trabajo terminado. De Claude Code tomamos la densidad útil: paneles laterales con lo que el agente está haciendo de verdad (archivos, diff, terminal, contexto) y una caja de "siguiente paso" que te dice qué decidir.

## 2. Modelo mental (de las referencias a Potion)

| Referencia | En Potion | Notas |
|---|---|---|
| Bot (Grok) | **Persona** | Nombre, mascota (forma + color), rol, modelo, soul |
| Primary Bot con estrella | **Coordinador** (Ada) | Badge de estrella; es a quien le hablas por defecto |
| Un chat por bot | **Varias sesiones por persona** | Como los grupos de Claude Code: la persona se despliega y muestra sus sesiones; "Nueva sesión" = mismo agente, contexto limpio, misma memoria |
| Tarjeta de tarea con "Done", rama, PR, archivos cambiados, "Open in Cursor" | **Tarjeta de trabajo** en el chat del coordinador | Una por sesión hija o tarjeta del tablero: estado (en curso / revisión / verificada / bloqueada), rama del worktree, ±líneas, botones "Ver diff", "Ver evidencia", "Abrir sesión" |
| "Bot's screen" (pantalla del ordenador) | **Pantalla del agente** (panel derecho) | Lo que hace ahora: herramienta en curso, salida de terminal, última captura de `control-android`, diff del worktree |
| Routines (diarias, semanales) + run history | **Rutinas** (pendiente en el hub) | Tareas programadas por persona; agrupan el sidebar como en Grok (Diarias / Semanales / Sin rutina) |
| Auto Review + tarjeta "Allow once / Deny / Always" | **Tarjeta de permiso** | Aprobar / Denegar / Aprobar y no volver a preguntar; con `defaultToNo`, sin aprobar de un toque |
| Plugins / connectors | **Skills y MCP** | Lista de lo que cada persona puede usar (de su rol) |
| Archivo .md en el chat que se abre en un lector | **Evidencia y documentos** | Capturas, video, logs, decisions.tsv, informes: chip en el chat → visor modal |
| Contexto % y desglose (Claude Code) | **Uso y cuota** | Cuota de 5 h / 7 días de la cuenta + coste del turno |
| Caja "siguiente paso" (Claude Code) | **Resumen del agente** | Al final de un turno: qué cambió, qué falta, una pregunta con botones |

## 3. Estructura de pantalla

### Escritorio (≥ 1024 px): tres columnas, la derecha plegable
1. **Sidebar (280–320 px)**: buscador, "+ nueva persona". Arriba, el coordinador destacado (estrella). Debajo, personas agrupadas (por rutina o por proyecto), cada una con su mascota animada según su estado, nombre, último mensaje y hora; punto azul = sin leer, mascota en "esperando permiso" = la señal más visible. Desplegable: sesiones de esa persona. Pie: Tablero, Evals, Skills/Plugins, Ajustes, cuota.
2. **Chat (flexible, columna de lectura ~720 px)**: cabecera con mascota + nombre + sesión (selector) + estado. Mensajes: los tuyos en burbuja oscura a la derecha; los del agente como texto sin burbuja o burbuja clara a la izquierda (decidir en el prototipo); marcas de hora centradas; actividad de herramientas como filas plegables ("Bash · ./gradlew test ›"). Tarjetas de trabajo, permisos, evidencia y resumen intercaladas. La mascota del agente "trabajando" aparece al final mientras hay un turno en curso (sustituye al típico indicador de escritura).
3. **Panel derecho (360–420 px, con pestañas como Claude Code)**: Pantalla del agente · Archivos/Diff · Terminal · Tablero de la persona · Rutinas · Contexto y cuota. Se abre/cierra con iconos arriba a la derecha.

### Móvil (< 600 px)
- **Inicio**: fila superior con personas destacadas (mascotas grandes, coordinador con estrella), debajo la lista de conversaciones como en Grok móvil. Barra de búsqueda y "+".
- **Chat** a pantalla completa; el panel derecho se convierte en una hoja inferior (bottom sheet) con las mismas pestañas.
- **Permisos**: tarjeta en el chat + bandeja global (icono con contador) + notificación con acciones.
- **Tablero**: columnas en carrusel horizontal.

## 4. Lenguaje visual

- **Tono**: tranquilo, mucho aire, poco cromo. Las mascotas ponen el color; la interfaz es neutra.
- **Temas**: claro (gris muy suave, fondos blancos, como Grok) y oscuro (casi negro, bordes sutiles, como Claude Code). Ambos de primera clase. Color dinámico de Material You opcional en Android, pero el acento por defecto es neutro (negro/blanco) para que destaquen las mascotas.
- **Forma**: esquinas generosas (tarjetas 16–20 px, burbujas 18–22 px, botones pill), sombras casi nulas, separación por superficie y no por bordes.
- **Botón primario**: negro sólido en claro / blanco en oscuro, como Grok. Secundario: gris suave.
- **Tipografía**: una sans neutra (Inter o la del sistema), jerarquía por peso (400/500/600), monoespaciada solo para código, rutas y comandos.
- **Estados de color** (pequeños, nunca dominantes): verde "hecho/verificado", azul "sin leer/en curso", ámbar "esperando permiso/bloqueado", rojo "error". Siempre acompañados de forma o texto (accesibilidad).
- **Movimiento**: las mascotas viven (parpadeo, respiración, estados). La interfaz es sobria: transiciones cortas (150–250 ms), nada rebota salvo las mascotas. Respetar "reducir movimiento".

## 5. Mascotas

- Ver `design/mascots/` (en construcción): formas propias de Potion, un color plano, ojos, **animadas** y con una expresión por estado de sesión (idle, en cola, trabajando, esperando permiso, error, detenida, hecho).
- La mascota es el indicador de estado principal en el sidebar y en la cabecera del chat.
- El selector "crear persona" es como el de Grok: mascota grande, fila de colores, fila de formas, nombre; y debajo **plantillas** de roles (Coordinador, Worker, Verificador, Revisor) en vez de sugerencias genéricas.

## 6. Pantallas a prototipar (prioridad)

1. Escritorio: sidebar + chat del coordinador con tarjetas de trabajo de dos workers, una tarjeta de permiso y un resumen; panel derecho en "Pantalla del agente".
2. Móvil: inicio (personas + conversaciones), chat con tarjeta de permiso, hoja inferior con la pantalla del agente.
3. Crear persona (escritorio y móvil).
4. Tablero kanban (escritorio) con una tarjeta rechazada por el guardrail ("falta un PASS de otra sesión").
5. Visor de evidencia (captura antes/después + video) y lector de documento.
6. Estados vacíos (sin personas), hub desconectado, sesión en cola, cuota al 70 %.
7. (Cuando exista en el hub) Rutinas: lista y editor con "Probar ahora" e historial.

Datos de ejemplo: `protocol/examples/*.json` (Ada coordinadora, Kai worker, Vera verificadora, Rex revisor; sesiones, permisos, eventos, tablero, cuota).

## 7. Lo que el hub todavía no tiene (y la UI va a pedir)

| Pide la UI | Estado en el hub | Propuesta |
|---|---|---|
| Mascota por persona (forma + color) | Solo `color` | Añadir `avatar: { shape, color }` a `persona.yaml` y al protocolo |
| Crear / editar personas desde la app | Solo lectura (archivos) | `persona.create`, `persona.update` (escribe `persona.yaml` y `soul.md`) |
| Rutinas | No existe | Scheduler en el hub + `routine.*` y su historial (fase nueva) |
| Tarjetas de trabajo de hijos (rama, ±líneas, PR) | Hay sesiones hijas y worktrees, sin estadísticas | Evento `child.summary` con rama, diffstat y enlace |
| Pantalla del agente | Hay eventos de herramientas | Vista derivada de los eventos + última evidencia; capturas en vivo más adelante |
| Sin leer / último mensaje en la lista | No hay | `lastMessage`, `unread` por sesión (o calcularlo en la app) |
| Resumen con pregunta y botones | No hay | Convención en el contrato del rol + evento `summary` |

## 8. Fuera de alcance del prototipo
iOS, equipos multiusuario, voz, pagos/Vault (de Grok Bot no lo necesitamos).
