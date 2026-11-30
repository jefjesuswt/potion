# Versiones y novedades

Potion usa [versionado semántico](https://semver.org/lang/es/). El registro completo está en el [CHANGELOG del repositorio](https://github.com/jefjesuswt/potion/blob/main/CHANGELOG.md) y cada versión se publica en [GitHub Releases](https://github.com/jefjesuswt/potion/releases).

## Próxima versión (en desarrollo)

**Verificación real para agentes.** Las apps se pueden manejar como un usuario y traer evidencia sin tocar tu pantalla:

- puerto de control opcional en la app de escritorio y CLI `potion-ctl` (no va en el paquete de release);
- skills `verify-potion-desktop` y `verify-potion-android`, generadas con `create-verification-skill`;
- cuatro skills de pstack incluidas en `skills/pstack/`.

Más detalles en [Verificación con agentes](./guia/verificacion).

**Tablero más claro, en los dos clientes:**

- la tira del pipeline ocupa todo el ancho, con tooltips y una animación distinta según lo que pasa en cada paso;
- las tarjetas que te necesitan respiran con su propio contorno y llevan una pastilla con el motivo;
- las tarjetas en Ready muestran Build «preparado»;
- el tablero se usa bien en ventanas y pantallas pequeñas.

**Más cambios:**

- el pie del compositor muestra el entorno (carpeta, rama y worktree);
- «Settings → Hub» muestra la versión de Potion («Potion X.Y.Z»);
- escritorio: menú «+» pegado a su botón, menú de navegación que se despliega desde la fila «Menu», tarjeta de emparejamiento con el QR a la izquierda y PIN que se renueva solo;
- escritorio: un solo tamaño de texto y sin negritas.

**Arreglos:** una sesión sin entorno sale siempre como «No environment»; el PIN del escritorio se renueva al reiniciar el hub; el tooltip del entorno en Android se lee bien.

## 0.1.0 — 2026-11-29

Primera versión empaquetada.

- **Hub** local con personas, sesiones de Claude, OpenCode y agy, y emparejamiento por QR y PIN.
- **Clientes**: Android y escritorio.
- **Tablero** con coordinador, worker, verificador y revisor; gates deterministas (`.potion/harness.json`) y evidencia por tarjeta.
- **Chat**: enviar o encolar mientras el agente trabaja, permisos, preguntas, revisión de planes, panel del agente, terminal, navegador compartido y artefactos.
- **Memoria y conocimiento**: USER.md, MEMORY.md por persona con límite, aprendizajes (reflect) y compactación.
- **Rutinas** programadas con historial.
- **Búsqueda web** con SearXNG local, que el hub arranca solo.
- **Servicios locales**: la app de escritorio arranca el hub, y desde «Settings → Hub» se arrancan, reinician y detienen el hub y SearXNG.
- **Debates, arena** y evals de souls.
- **Paquete para Linux** con `potion-gpui`, `potion-hub` e `install.sh`.

Arreglos destacados: guardar una persona o su memoria desde el escritorio; QR de emparejamiento real; el chat baja solo y ofrece «Jump to latest»; aviso de las líneas que quita una propuesta que compacta la memoria; Ajustes de Android ya no se bloquea al abrir.

## Próximamente

La siguiente gran dirección es una **Potion lúdica**: que el trabajo largo se sienta un poco como un juego sencillo, con confirmaciones con personalidad, progreso de lectura, experiencia y niveles por persona, logros y roles propios, sin robar atención al trabajo y siempre con opción de apagarlo. Aún no está implementado.
