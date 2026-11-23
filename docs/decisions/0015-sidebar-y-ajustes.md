# 0015 — Sidebar completo y pantallas de ajustes

- **Fecha**: 2026-11-23
- **Estado**: aceptado; la cabecera, la cuota y Ajustes los cambia [0016](0016-compositor-y-panel-de-ajustes.md)

## Contexto
El sidebar de la app solo tenía «Board» en el pie. Faltaba la maquetación del prototipo (`design/prototypes/assets/potion.js`, `sidebar()`):
- **arriba**: el estado del hub, «+» para una persona nueva y la búsqueda;
- **en la lista**: el grupo «Team · N»;
- **en el pie**: Tablero, Permisos, Evals, Skills y MCP, Ajustes y la cuota.

El prototipo no dibuja esas pantallas: los enlaces van a `#`. Se pidió pasar la maquetación completa aunque parte de ella aún no haga nada, y que Ajustes muestre los proveedores (Claude y OpenCode), los modelos y el esfuerzo.

## Decisión
- **Cabecera del sidebar** (`SidebarHeader`):
  - «Hub connected / Connecting… / Hub offline», siempre visible;
  - «+», que de momento avisa de que crear personas llegará pronto;
  - búsqueda (`filterGroups`): si la persona coincide (nombre, rol o modelo), sale con todas sus sesiones; si solo coinciden algunas sesiones, sale con esas.
- **Lista**: «Team · N» después del coordinador; cada persona muestra «rol · modelo» junto al nombre.
- **Pie** (`SidebarNav`):
  - Board, con las tarjetas por confirmar;
  - Permissions, con los permisos pendientes;
  - Evals, Skills & MCP y Settings;
  - la cuota de 5 h con su barra (avisa a partir del 70 %) y la de 7 días.
- **Pantallas** (`ui/settings`), sobre los componentes compartidos `Page`, `PageSection` y `SettingRow`:
  - **Permissions** (datos reales): todos los permisos pendientes de todas las sesiones, con la misma `PermissionCard` del chat; el modo de permisos por defecto de cada persona; las reglas recordadas («Soon»).
  - **Settings**:
    - proveedores: Claude, el de por defecto, y OpenCode, para el revisor;
    - los modelos del catálogo, cada uno con sus niveles de esfuerzo;
    - el modelo, el esfuerzo y el modo de cada persona;
    - los límites de sesión del SPEC §6.1;
    - el hub, las notificaciones y la apariencia.
    - Editar todo eso desde la app lleva «Soon»: hoy vive en `config.yaml` y en `persona.yaml`.
  - **Evals** y **Skills & MCP**: lo que hay hoy (`eval-souls.ts`, el MCP `potion` integrado) y lo que vendrá, con «Soon».
- **Tablero responsive** (`boardGrid`): cada fila lleva tantas columnas como quepan a un mínimo de 220 dp; las demás bajan a la fila siguiente. En una pantalla ancha caben las siete en una sola fila; en el móvil va una por fila. Ya no hay scroll horizontal.
- **`.tsv`**: si la tabla no cabe al ancho mínimo de sus columnas (panel estrecho o móvil), cada fila se muestra como una ficha de «campo: valor».

## Verificación
- **`UiLogicTest`**: la búsqueda (por modelo, por sesión, por el rol en inglés), `boardGrid` (3 por fila a 906 dp, 7 en una pantalla ancha, 1 en el móvil) y `tsvColumnWidths`.
- **`BoardE2ETest`** (hub real): recorre Permissions, Evals, Skills & MCP y Settings, y prueba la búsqueda «verif», que deja solo a Vera. Capturas: `7b-permisos`, `7c-skills-mcp`, `7d-ajustes` y `7e-busqueda`.
- **No se probó**: Permissions con permisos pendientes de verdad. Hace falta una sesión de Claude; la tarjeta es la misma del chat, que ya estaba probada.
