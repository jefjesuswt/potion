# Verificación real: evidencia (2026-11-29)

## verify-potion-desktop: probada de punta a punta
1. `launch`: hub aislado en :7419 y la app en la pantalla oculta. `doctor` en verde.
2. `ctl click nav_menu_row` → `nav_settings` → `settings_nav_Knowledge`, y `shot`: `desktop-knowledge-por-potion-ctl.png`.
3. `ctl click sidebar_plus` abre el menú «+» (`desktop-menu-mas-por-potion-ctl.png`). `ctl key escape` lo cierra. `ctl type "kai"` en el buscador filtra la lista a una persona.
4. `cleanup`: no queda ninguna app, ni hub, ni socket, ni pantalla oculta. La evidencia sigue en su carpeta.
5. **El cursor y el foco del usuario no se movieron en ningún paso** (`hyprctl cursorpos` y `activewindow` antes y después).

Lo que salió en la prueba y quedó arreglado en el helper:
- la ruta del socket era demasiado larga (> 108 bytes);
- el espacio de trabajo no estaba atado a la pantalla oculta;
- se buscaba la ventana por título antes de tenerlo;
- una app huérfana sobrevivía a un `launch` fallido;
- el timeout del cliente era corto con el host cargado.

## verify-potion-android: probada en parte
- `launch` llega a emparejar la app con el hub aislado usando el PIN (con el token de 64 caracteres, `adb input text` perdía caracteres). `doctor` da en verde: hub, `adb reverse`, app y emparejamiento.
- La pasada completa con evidencia quedó bloqueada por el emulador: con la carga del host en 15–28, Android mostraba «Process system isn't responding» (system_server, no Potion). Hay que repetirla con el emulador reiniciado o el host descargado.
