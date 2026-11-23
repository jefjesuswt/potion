# Potion — brief de UI

> Para el agente de diseño. El contexto completo está en [SPEC.md](SPEC.md). Este documento es el encargo de la UI.
>
> **Estilo y modelo de interacción**: ver [design/DIRECTION.md](../design/DIRECTION.md) (referencias de Claude Code y Grok Bot, mascotas animadas). Si algo choca entre ambos documentos, manda DIRECTION.md.

## Qué estás diseñando

Potion es el control remoto de un equipo de agentes de programación (Claude Code) que corren en el PC del usuario. Con la app el usuario:

1. ve a sus **personas** (agentes con identidad propia) y sus **sesiones**,
2. chatea en vivo con cualquier sesión, la **redirige** (steer) o la **interrumpe**,
3. **aprueba o deniega permisos** con un toque,
4. sigue el trabajo en un **kanban**,
5. revisa la **evidencia** (capturas, video, veredictos) antes de dar algo por hecho.

Hay un solo usuario, que es desarrollador. Prefiere densidad de información a decoración, pero con criterio estético.

## Plataformas y stack (obligatorio)

- **Kotlin + Compose Multiplatform**: Android (principal) y escritorio Linux, con la misma UI.
- **Material 3** con color dinámico en Android y un tema propio de respaldo. Claro y oscuro.
- Diseño adaptable con *window size classes*:
  - **Compacto (móvil)**: drawer modal.
  - **Medio y expandido (tablet y escritorio)**: drawer permanente + lista + detalle.
- Sin lógica de negocio en la UI. Los composables reciben estado y emiten eventos (*state hoisting*).
- Cada pantalla tiene **previews de todos sus estados** (vacío, cargando, normal, error, desconectado), con datos de ejemplo sacados de `protocol/` (ver "Datos de ejemplo").

## Pantallas

### 1. Drawer de personas (navegación principal)

- Una lista de personas con avatar o inicial, color, nombre y rol (coordinador, worker, verificador…).
- Un indicador de estado por persona: sin sesiones activas, trabajando, esperando permiso (el más visible) o bloqueada.
- Al expandir una persona se ven sus **sesiones** (título, proyecto, hace cuánto, estado), con un botón **"Nueva sesión"** que deja claro que empieza **sin el contexto anterior, pero con la misma memoria**.
- Accesos fijos: **Tablero**, **Permisos pendientes** (con contador) y **Ajustes**.
- Un indicador de conexión con el hub: conectado, reconectando o desconectado.

### 2. Chat de sesión

- Cabecera: persona, proyecto, rama/worktree, modelo y estado. Un menú con detener sesión, cambiar modelo y ver memoria.
- Mensajes en streaming: los textos del agente se van escribiendo en vivo.
- Las **llamadas a herramientas** van como filas compactas y plegables: icono, nombre y resumen (p. ej. `Bash · ./gradlew test`, `Edit · LoginScreen.kt`). Al expandir, se ve el input y el resultado truncado.
- **Permisos dentro del chat**, como una tarjeta destacada (ver pantalla 4).
- **Compositor** con tres acciones:
  - **Enviar**, si la sesión está libre.
  - **Redirigir (steer)**, si la sesión está trabajando: el mensaje se mete en el turno en curso.
  - **Interrumpir**: para el turno y opcionalmente manda el mensaje.
  - Mientras el agente trabaja, el compositor deja claro que el mensaje *redirige*.
- Un medidor discreto de uso (tokens o turnos) de la sesión.

### 3. Tablero (kanban)

- Columnas: Backlog, Listo, En curso, Revisión, Verificado, Hecho y Bloqueado.
- Cada tarjeta muestra título, proyecto, owner (persona), chips de veredicto (PASS/FAIL/BLOCKED) y cuántas evidencias tiene.
- **Móvil**: columnas en pestañas o carrusel horizontal. **Escritorio**: columnas lado a lado con arrastrar y soltar.
- **Las transiciones prohibidas se ven como prohibidas.** Si una tarjeta no puede pasar a "Verificado" sin el PASS de otro agente, la UI lo explica en el momento del intento; no esperes a un error del servidor.
- El detalle de tarjeta incluye descripción, feature enlazada, sesiones relacionadas, historial de veredictos, galería de evidencia y comentarios.

### 4. Permisos

- **Tarjeta de permiso** con persona, sesión, herramienta, resumen legible de lo que va a hacer, ruta afectada y motivo.
- Acciones: **Aprobar**, **Denegar** (con un motivo opcional) y **"Aprobar y no volver a preguntar"**.
- Si el permiso viene marcado `defaultToNo`, la acción por defecto es Denegar, **no hay aprobación de un solo toque** (pide confirmar) y no se ofrece "no volver a preguntar".
- **Bandeja de pendientes** con todos los permisos de todas las sesiones, ordenados por antigüedad.
- **Notificación de Android** con acciones Aprobar y Denegar, sin abrir la app. En la v1 la muestra la app de **ntfy** (docs/decisions/0005); más adelante la mostrará Potion vía UnifiedPush. Diseña su texto y cómo se ve dentro de Potion. Al tocarla se abre `potion://session/<id>` o `potion://card/<id>`.
- La app debe enviar `client.presence { foreground }` al pasar a primer o segundo plano: el hub solo manda push cuando no la estás mirando.

### 5. Evidencia y veredictos

- Un visor de capturas y video con un modo **antes/después** lado a lado.
- El veredicto (PASS/FAIL/BLOCKED) va con su motivo, quién lo dio (persona) y enlaces a la evidencia.
- Una vista del **log de decisiones** (tabla con hora, fase, decisión, motivo y resultado), con la sección **"Atención"** del revisor arriba.

### 6. Persona (detalle)

- Rol, modelo y permisos, en solo lectura en la v1.
- `soul.md`, renderizado.
- **Memoria**: la lista de recuerdos, y las **propuestas de recuerdos nuevos** con Aceptar o Rechazar.

### 7. Emparejamiento y ajustes

- Emparejar con el hub escaneando un QR.
- Ajustes: hub, notificaciones, tema y densidad.

## Interacciones clave (deben sentirse inmediatas)

1. Llega una notificación de permiso → Aprobar desde la notificación → la sesión sigue trabajando.
2. El agente va por mal camino → escribes en el compositor → **Redirigir** → el chat muestra que el mensaje entró en el turno.
3. Le dices al coordinador "dile a Kai que deje eso y arregle el login" → en el drawer se ve cómo cambia el estado de Kai.
4. Una tarjeta llega a Revisión → abres la evidencia → comparas antes y después → la mueves (o no te deja, y te dice por qué).

## Estados que no pueden faltar

- **Hub desconectado o reconectando**: banner no intrusivo. Lo pendiente se conserva y se recupera al reconectar.
- **Sin personas** (primer uso) y **sin sesiones**.
- **Sesión bloqueada** (BLOCKED) con su motivo bien visible.
- **Sesión en cola** (estado `queued`): se ve en el drawer y en el chat, con su posición. No se puede escribir hasta que arranque.
- **Aviso del hub** (`notice`): poca RAM, cuota al 70 % o "en cola (posición N)".

## Datos de ejemplo

Usa fixtures JSON con la forma del protocolo (SPEC §14) en `protocol/examples/`. Si todavía no existen, créalos con estos casos mínimos:

- Personas:
  - **Ada** (coordinador, opus): 1 sesión activa.
  - **Kai** (worker, sonnet): 2 sesiones, una esperando permiso.
  - **Vera** (verificador, haiku): una sesión con veredicto FAIL.
  - **Rex** (revisor, opencode / DeepSeek): sin sesiones.
- Un permiso de `Bash` normal y otro con `defaultToNo: true`.
- Un tablero con al menos una tarjeta en cada columna y una tarjeta bloqueada. **Ya existe**: `protocol/examples/board.json`. Para mostrar por qué un movimiento no se permite, usa los códigos de error de SPEC §11.

## Entregables

1. Sistema de diseño: tema M3 (color, tipografía, formas), tokens propios para los estados de agente y de veredicto, y componentes base (fila de herramienta, tarjeta de permiso, chip de veredicto, indicador de estado).
2. Las pantallas 1–7, compacto y expandido, claro y oscuro.
3. Composables en `app/shared/ui/` (o donde marque la estructura del repo), con previews de cada estado.
4. Una nota breve con las decisiones de diseño y las dudas que hayan quedado abiertas.

## Fuera de alcance

- Conexión real con el hub. La UI trabaja con estado de ejemplo.
- Edición de personas y roles (solo lectura en la v1).
- iOS.
