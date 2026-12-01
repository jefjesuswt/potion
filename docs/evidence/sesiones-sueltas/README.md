# Evidencia: sesiones sueltas, fase 1 (pantallas)

Contrato: `docs/features/sesiones.md`, estados 1 a 6. Escritorio (GPUI) manejado con `verify-potion-desktop` en la pantalla oculta, contra un hub aislado que lee en solo lectura las sesiones reales de la máquina.

| Estado | Captura | Qué se comprobó |
|---|---|---|
| 1 Sección | `escritorio-1-lista.png` | 120 sesiones de Claude Code, 33 de Antigravity y 17 de opencode, con insignia, carpeta·rama y fecha. Ya no salen los turnos auxiliares `potion-aux-*`. |
| 3 Leer | `escritorio-3-leer.png` | Historial en solo lectura y pie «Continue in a copy». |
| 4 Copia | `escritorio-4-copia.png` | «Copy of …»; a «¿Cuántos commits dijiste que había?» Claude responde «2», el dato de la original. El `.jsonl` original tiene el mismo sha256 antes y después. |
| 5 Sin copia | `escritorio-5-antigravity.png` | Aviso de vista previa parcial, aviso de uso en otra app, «Continue here» y «Just read». |
| 6 Nueva | `escritorio-6-nueva.png`, `escritorio-6-nueva-respuesta.png` | «+» → «New session»: runtime, carpeta o «No environment»; el primer mensaje arranca una sesión `loose-claude` que responde. |

El estado 2 (vacía) está cubierto por tests de vista en los dos clientes. Las copias de prueba que Claude Code guardó en `~/.claude/projects` se borraron después.

Android: pendiente de la pasada en el emulador.
