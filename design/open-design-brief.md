# Encargo: prototipos de UI de Potion (escritorio y móvil)

Diseña los prototipos de alta fidelidad de **Potion**: una app (Android + escritorio Linux, Compose Multiplatform + Material 3) para dirigir un equipo de agentes de programación. Los prototipos son HTML estático, sin lógica real, con datos de ejemplo.

## Lee primero (archivos locales, rutas absolutas)
- Dirección de diseño, obligatoria: `/home/jeffrey/coding/proyectos/potion/design/DIRECTION.md`
- Pantallas, estados y datos: `/home/jeffrey/coding/proyectos/potion/docs/UI-BRIEF.md`
- Referencias visuales: `/home/jeffrey/coding/proyectos/potion/design/references/`
  - 1–7: Claude Code desktop, oscuro (sidebar, chat, paneles derechos);
  - 8–18: Grok Bot, claro y oscuro (bots con mascotas, chat, tarjetas de tarea, rutinas, móvil).
  Son inspiración: no copies marcas, nombres ni personajes.
- Datos de ejemplo: `/home/jeffrey/coding/proyectos/potion/protocol/examples/` (`personas.json`, `sessions.json`, `permissions.json`, `session-events.json`, `board.json`, `quota.json`).
- Mascotas: si existe `/home/jeffrey/coding/proyectos/potion/design/mascots/mascots.html`, usa sus formas y colores (son las mascotas de Potion, animadas). Si no existe, usa un círculo de color plano con dos ojos ovalados blancos como sustituto y márcalo como provisional.

## Entregables
1. **Prototipo de escritorio** (marco de 1440×900): las pantallas 1, 3, 4, 5 y 6 de la sección 6 de DIRECTION.md, en tema oscuro y, para la pantalla principal (1), también en claro.
2. **Prototipo móvil** (marco de 390×844): las pantallas 2, 3 y 6 de esa misma sección, en tema claro y, para el chat, también en oscuro.
3. Una página índice que enlace todas las pantallas, con una nota breve de decisiones de diseño: tipografía, tokens de color de claro y oscuro, radios y espaciado. Así se pueden portar a Compose.

## Reglas
- Sigue DIRECTION.md: interfaz neutra y tranquila, el color lo ponen las mascotas, botón primario negro (claro) o blanco (oscuro) en forma de píldora, esquinas generosas, casi sin sombras.
- Debe verse el modelo de Potion:
  - personas con varias sesiones;
  - el coordinador con estrella;
  - tarjetas de trabajo de los workers en el chat del coordinador;
  - tarjeta de permiso (Aprobar / Denegar / No volver a preguntar);
  - "pantalla del agente" en el panel derecho;
  - mascota en su estado (trabajando, esperando permiso, error…).
- Textos de la interfaz en español.
- Accesible: contraste AA, estados con forma o texto además de color.
