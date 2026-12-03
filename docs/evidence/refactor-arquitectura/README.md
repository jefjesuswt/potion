# Refactor de arquitectura: evidencia (2026-12-02)

Cambio interno, sin cambios de comportamiento. Lo que se comprobó en las apps reales después de juntar las tres ramas:

## Android (emulador)
- **Portada (01).** Personas y sesiones con sus mascotas. Ya pasa por `HomeListModel` y `WorkspaceNavigator`.
- **Chat (02).** Se envía «Di hola» y llega la respuesta. Ya pasa por `ChatStateHolder`.
- **Rutinas, tablero, ajustes y vuelta a la portada con Back (03).**

## Escritorio (GPUI)
- **Tablero, rutinas, sesiones y permisos (01).** Tablero, rutinas y debates son ya entidades propias, con sus gateways tipados.
- **Sesiones sueltas cargadas (02).** `LooseSessionsView`.
- **Ajustes y editor de persona (03).** `SettingsView` y `PersonasView`.
- **Chat (04).** Se envía un mensaje y llega la respuesta.
- **Cambio de idioma (05).** Los placeholders se traducen solos desde su clave: «Buscar», «Escribe un mensaje…».

## Tests
- Hub: 427 (antes 398).
- GPUI: 178 (antes 174).
- Compose: `:shared:desktopTest :ui:desktopTest :desktopApp:test :androidApp:compileDebugKotlin`, en verde.
- Invariantes: en verde. Ya no queda ningún archivo de producción por encima de 300 líneas, y la lista de excepciones (`OVERSIZED`) desapareció.
