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

## verify-potion-android: probada de punta a punta (con el emulador reiniciado)
1. `launch`: compila, instala, arranca un hub aislado en :7418 y empareja la app con el PIN. `doctor` en verde.
2. Ajustes → Knowledge → Kai, todo por tag. Añadí texto a su `MEMORY.md` y pulsé `knowledge_save_kai` (`android-memoria-kai-guardada.png`).
3. **Efecto comprobado en disco:** `personas/kai/memory/MEMORY.md` pasó a «# Memoria de Kai verificado».
4. `cleanup`: no queda hub, ni `adb reverse`, ni bloqueo del emulador. La evidencia sigue en su carpeta.

Lo que salió en la prueba y quedó arreglado:
- `uiautomator dump /dev/tty` se colgaba;
- el token de 64 caracteres llegaba mutilado (se empareja con el PIN);
- el bloqueo del emulador lo tenía un proceso efímero;
- el SDK sin licencias del entorno;
- los diálogos «isn't responding» del sistema con el host cargado;
- **un toque en la franja inferior era un gesto de «atrás»**: ahora `tap` desplaza antes el objetivo.

Antes del reinicio, con la carga del host en 15–28, el emulador entero dejaba de responder («Process system isn't responding»). Reiniciarlo lo resolvió.
