# Pulido de UI: evidencia (2026-11-29)

Capturas reales. GPUI en la pantalla oculta y Android en el emulador, contra un hub de prueba con 4 personas, el tablero sembrado y 3 sesiones (repo en `main`, worktree `potion/demo`, carpeta sin git).

- `gpui-menu-mas.png`: el menú «+» sale pegado al botón.
- `gpui-menu-pie.png`: el menú del pie se despliega desde el propio botón, con su mismo ancho.
- `gpui-tablero.png`: un solo tamaño de texto y sin negritas. Las tiras van a todo el ancho; Ready lleva tira; la tarjeta Verified tiene contorno y «Confirmar hecha».
- `gpui-respira-y-pulso.png`: 3 fotogramas. El contorno respira sin el cuadrado de antes, y el anillo de Build en Ready pulsa.
- `gpui-tooltips.png`: «Review · falló» y «Build · en curso».
- `gpui-tablero-900x700.png` y `gpui-detalle-superpuesto.png`: ventana pequeña. Las columnas mantienen su ancho y el detalle se superpone.
- `gpui-emparejar.png`: QR a la izquierda, datos a la derecha y «Potion 0.1.0 · :7418». Tras reiniciar el hub, el PIN que muestra es el nuevo (`/pair` responde 200) y el viejo da 401.
- `gpui-entorno-pie.png` y `gpui-sin-entorno.png`: carpeta + rama, worktree, sin git y «Sin entorno».
- `android-tablero.png`, `android-entorno-compacto.png` y `android-tooltip-rama.png`: lo mismo en el móvil.

No visto en vivo: el spinner de un paso en marcha y las animaciones de una sola vez (pop y sacudida). Hace falta una sesión trabajando en una tarjeta; están cubiertos por tests (`step_activity`/`stepActivity`).
