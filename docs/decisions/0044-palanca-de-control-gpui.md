# 0044 — La palanca de control de GPUI y las skills de pstack

## Contexto
El orden de poteto (pstack, `docs/guide/06-verify-and-ship.md`) es primero confianza y después paralelismo: un solo agente tiene que poder levantar la app, usarla como un usuario y demostrar con evidencia que funciona. Potion ya tiene el paralelismo (coordinador, arena, debates), pero no ese arnés para su cliente de escritorio:
- `control-desktop` está desfasada: habla de tests de Compose y abre la app en la pantalla del usuario.
- Para clicar en GPUI solo hay herramientas del sistema (`ydotool`, `vclick`) que mueven el cursor real. El 2026-11-29 la ventana se abrió dos veces en el escritorio del usuario.
- La web tiene CDP. GPUI no tenía nada equivalente.

## Decisión
1. **Puerto de control en GPUI**, solo con la feature `control` (`cargo build --features control`). Nunca va en el paquete de release.
   - Con `--control <socket>`, la app abre un socket Unix (permisos 600) y atiende peticiones JSON, una por línea.
   - Lee los elementos marcados con `test_support()`, que gpui-kit registra cada frame con su id, etiqueta, rol, límites y estado.
   - Inyecta los eventos (ratón, teclado, scroll) con `Window::dispatch_event` **dentro de la ventana**: no mueve el cursor del sistema ni roba el foco.
2. **`potion-ctl`**: un CLI pequeño que habla con ese socket. Es la «palanca» de pstack: pocos comandos con trabajo real, errores que dicen qué hacer, `--help` completo y salida JSON.
3. **Skills de pstack en el repo** (`skills/pstack/`, MIT, Lauren Tan): `create-verification-skill`, `maintain-verification-skill`, `correct` y `show-me-your-work`, con su guía de Claude Code. Viajan con Potion para que funcionen en cualquier proyecto.
4. **Las skills de verificación de Potion se generan con `create-verification-skill`**: `verify-potion-desktop` (con `potion-ctl`) y `verify-potion-android` (con `adb` y `uiautomator`). Reemplazan a `control-desktop` y `control-android`. El mapa de features sigue en `docs/features/`, que `invariants` ya hace obligatorio; no se duplica dentro de la skill.

## Consecuencias
- Verificar GPUI deja de depender de coordenadas y del cursor del usuario.
- Cualquier elemento que una skill quiera usar necesita `test_support()` con un id estable, como ya piden los feature maps.
- `maintain-verification-skill` puede correr como rutina diaria de Potion.
