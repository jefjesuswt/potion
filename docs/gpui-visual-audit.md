# Auditoría visual de Potion GPUI (`gpui/`)

Comparativa de implementación actual frente a [design/DIRECTION.md](file:///home/jeffrey/coding/proyectos/potion/design/DIRECTION.md) y diagnóstico técnico de por qué la app actual "luce horrible".

> [!IMPORTANT]
> **Bloqueo al capturar capturas en vivo esta noche (`hyprlock`)**: al lanzar `./gpui/target/debug/potion-gpui` en `WAYLAND_DISPLAY=wayland-1`, Hyprland mapeó la ventana `Potion` en el workspace `2` (`at: [55, 7]`, `size: [762, 886]`), pero al capturar esa región con `grim` salió la capa de bloqueo `hyprlock` (`session locked`, PID `441777`), ya que la sesión física está bloqueada. Se eliminó esa imagen y se documentan aquí todos los defectos verificados directamente en código e inspección de ventana. Mañana, con la sesión desbloqueada, toca lanzar `skills/control-desktop/scripts/capture.sh` en distintas vistas (chat, tablero, personas, terminal, claro/oscuro) para completar la evidencia visual en píxeles.

---

## P0 — Críticos (rompen tema, contraste y capas base)

1. **`gpui_kit::component::theme::Theme` nunca se sincroniza con `AppState.dark_mode`**
   - **Dónde**: [gpui/src/main.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/main.rs#L48-L65), [gpui/src/theme/mod.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/theme/mod.rs), [gpui/src/ui/shell.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/shell.rs#L147-L268).
   - **Causa**: `AppState` arranca en `dark_mode = true` usando `PotionColors` (`#0B0C0E`), pero nunca llama a `Theme::change(ThemeMode::Dark / Light, ...)` en `main.rs` ni al pulsar `toggle_theme`. Los widgets de `gpui_kit::component` (`Button`, `Input`, `Textarea`, `Switch`, `TextView`, `h_resizable`) renderizan con la paleta clara por defecto sobre contenedores oscuros.
   - **Fix**: sincronizar `gpui_kit` `ThemeMode` al iniciar y en `on_toggle_theme`, alineando sus tokens de fondo/superficie/primario/borde con `PotionColors`.

2. **La tipografía base (`Inter`) se registra pero nunca se aplica**
   - **Dónde**: [gpui/src/theme/mod.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/theme/mod.rs#L101-L110) vs [gpui/src/ui/shell.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/shell.rs#L266).
   - **Causa**: `register_fonts(cx)` carga `inter_variable.ttf`, `jetbrains_mono.ttf` y `nerd_mono.ttf`, pero el contenedor raíz de `ShellView` no fija `.font_family("Inter")` (solo `changes.rs`, `terminal.rs` y `board/detail.rs` fijan fuente monoespaciada puntual). El resto de la app cae a la fuente por defecto del sistema o del tema sin configurar.
   - **Fix**: aplicar `.font_family("Inter")` en el raíz de `ShellView` y ajustar `Theme::global(cx).font_family`.

3. **Falta `gpui_kit::component::Root` envolviendo la ventana principal**
   - **Dónde**: [gpui/src/main.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/main.rs#L61-L63) y [gpui/src/ui/shell.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/shell.rs#L90-L96).
   - **Causa**: `open_window` monta `ShellView` directo en lugar de `Root::new(view, window, cx)`. `ShellView` llama a `window.push_notification(note, cx)`, pero sin `Root` las capas de notificaciones, modales, popovers y tooltips de `gpui_kit` quedan sin contenedor raíz ni estilos consistentes.
   - **Fix**: envolver `ShellView` con `Root` en `main.rs` (y mantener `ShellView` testeable directamente o vía `Root` en tests).

---

## P1 — Altos (jerarquía visual, cromo excesivo y paridad con `DIRECTION.md`)

4. **Dos cabeceras apiladas en el centro + estado repetido**
   - **Dónde**: [gpui/src/ui/sidebar.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/sidebar.rs#L82-L111), [gpui/src/ui/shell.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/shell.rs#L204-L240), [gpui/src/ui/chat/feed.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/chat/feed.rs#L38-L78).
   - **Causa**: El estado de conexión aparece dos veces (`sidebar` muestra `Hub v...` y además `shell.rs` dibuja una barra fija superior de conexión + botones de panel derecho `Cambios` / `Entorno` / `Terminal` encima de la cabecera propia del chat/tablero). `DIRECTION.md` pide *"poco cromo"* y cabecera limpia de persona/sesión con iconos de panel arriba a la derecha.
   - **Fix**: integrar los botones del panel derecho y el estado (solo visible cuando esté desconectado/error o discreto en sidebar) en una única cabecera limpia.

5. **Ancho de lectura sin limitar y aire/esquinas inferiores a `DIRECTION.md`**
   - **Dónde**: [gpui/src/ui/chat/feed.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/chat/feed.rs#L80-L90), [gpui/src/ui/sidebar_nav.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/sidebar_nav.rs#L14-L50).
   - **Causa**:
     - En [sidebar_nav.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/sidebar_nav.rs#L14-L50), las 5 vistas (`Tablero`, `Personas`, `Rutinas`, `Memoria`, `Ajustes`) se apilan como botones verticales ocupando altura fija encima de Personas/Sesiones en vez de ir al pie del sidebar o como pestañas compactas.
     - El feed del chat ocupa todo el ancho sin columna centrada de lectura (`~720 px` según `DIRECTION.md`).
     - Falta pulir radios generosos (16–20 px en tarjetas, 18–22 px en burbujas, botones pill) y separación por superficie en vez de tantos `border_1()` / `border_b_1()`.

6. **`class` / `app_id` vacío en Wayland/Hyprland**
   - **Dónde**: observado vía `hyprctl -j clients` -> `"title": "Potion", "class": ""`, y [gpui/packaging/potion.desktop](file:///home/jeffrey/coding/proyectos/potion/gpui/packaging/potion.desktop).
   - **Causa**: `WindowOptions` en [gpui/src/main.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/main.rs#L52-L59) no configura `app_id` (y `Window` en Wayland no asocia `StartupWMClass=Potion` ni icono del `.desktop`).
   - **Fix**: revisar opciones de `WindowOptions` / `application()` en `gpui_kit` para fijar `app_id = "potion"` y alinear `StartupWMClass`.

---

## P2 — Medios (ventanas estrechas, etiquetas crudas y estados vacíos)

7. **Layout en ventana estrecha (`762x886` en tiling 50/50 de Hyprland)**
   - **Dónde**: [gpui/src/ui/shell.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/shell.rs#L242-L264).
   - **Causa**: Cuando Hyprland abre la ventana en mitad de pantalla (`762 px` < `1024 px`), el sidebar (`268 px`) + toolbar con 3 botones de texto (`Cambios`, `Entorno`, `Terminal`) + panel derecho (`400 px`) comprimen severamente el área central.
   - **Fix**: hacer colapsable el sidebar o usar umbral `< 960 px` para ocultar/superponer panel y usar iconos compactos con tooltip en vez de labels largos en la barra superior.

8. **Formato crudo de estado en cabecera de chat e idiomas mezclados**
   - **Dónde**: [gpui/src/ui/chat/feed.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/chat/feed.rs#L68) y vistas Fase 3/4.
   - **Causa**: `format!("{persona_name} · {:?}", s.state)` imprime variantes Debug de Rust (`Idle`, `WaitingPermission`, `Running`) en lugar de etiquetas humanas en español (`En espera de permiso`, `Trabajando...`, `Lista`), y varias vistas de Fase 2/3/4 mezclan cadenas en inglés (`No routines yet.`, `Repo health`, `Previous runs`) con español (`Rutinas`, `Memoria Reflect`, `Ajustes`).
   - **Fix**: añadir helper de etiqueta humana para `SessionState` y unificar el idioma de la UI al español (respetando únicamente las etiquetas exigidas por tests/feature-maps donde corresponda).

9. **Mascotas por forma y rol**
   - **Dónde**: [gpui/src/ui/mascot.rs](file:///home/jeffrey/coding/proyectos/potion/gpui/src/ui/mascot.rs).
   - **Causa**: Aunque ya anima `Running`/`Starting`/`WaitingPermission` y diferencia ojos/badges por `SessionState`, todas las personas usan el mismo cuadrado redondeado (`.rounded(size_px * 0.34)`) ignorando el campo `shape` de `PersonaSummary` y la insignia de estrella del coordinador (`DIRECTION.md` §2/§5).
   - **Fix**: renderizar variantes geométricas según `shape` y añadir la estrella sutil para rol coordinador (`Ada`).
