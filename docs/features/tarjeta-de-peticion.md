# Tarjeta de petición (`RequestCard`)

## Propósito
Todo lo que el agente te pide en el chat se dibuja con la misma tarjeta, en Android (Compose `components/RequestCard.kt`) y en GPUI (`gpui/src/ui/request_card.rs`). Hoy son tres: un permiso, unas preguntas (clarify / `AskUserQuestion`) y un plan para revisar. Algo nuevo que espere tu respuesta, como verificar una tarjeta del tablero, debe usarla en lugar de hacer su propia tarjeta.

## Partes
| Parte | Qué lleva | Ejemplos |
|---|---|---|
| Inicio | Mascota de la persona o un icono | Mascota que espera; icono de mapa del plan |
| Título | Una línea en negrita, opcionalmente en el color del estado | «Kai wants to use Bash», «Plan ready for review» |
| Subtítulo | Líneas pequeñas bajo el título | Título del plan y «v1 · 0 comments», sesión |
| Estado | Pastilla al final de la cabecera | «Waiting for your answer», «Answered» |
| Cuerpo | El contenido propio | Comando en mono, preguntas del formulario |
| Acciones | Botones **alineados a la derecha** | «Review plan», «Send answers», Allow / Always / Deny |

## Estados esperados
| # | Estado | Qué debe verse |
|---|---|---|
| 1 | Esperándote | Borde del color de aviso; en Android, además, el lector de pantalla la anuncia (`liveRegion`) |
| 2 | Resuelta | Borde normal; la tarjeta queda en el chat como registro |

| 3 | Permiso de un agente delegado, en su hilo | Desde la fila «Waiting for you» de Agent tasks (o el panel, o la notificación, que abren `/session/<id>`) un toque abre el hilo (`thread_view`) con la tarjeta del permiso al final y a la vista (`permission_card_<requestId>`, dentro de `thread_permissions`): «Rex wants to use Bash», el comando y Allow / Always / Deny. Al responder desaparece |
| 4 | Permiso de un agente delegado, en el chat que lo lanzó | El chat padre (p. ej. el del coordinador) enseña también los permisos pendientes de sus hilos, con la mascota de quien pide y el subtítulo «In <título del hilo>»; se responden ahí mismo. Un chat sin hilos no enseña permisos de otras sesiones |

Los permisos piden respuesta siempre, así que su tarjeta siempre está en el estado 1. En los permisos con `defaultToNo`, el botón principal es «Deny» (lo seguro).

## Datos de prueba
Hub de `e2e/visual/compose-hub.ts`: Rex (`s-task`, lanzado por Kai desde `s-commits`) en `waiting_permission`, con un permiso Bash pendiente contestado en el WebSocket (`e2e/visual-permissions.spec.ts`).

## Evidencia
Web (estados 3 y 4): `e2e/visual-permissions.spec.ts`, capturas en teléfono y tableta, claro y oscuro.
Capturas de Android (plan, preguntas, permiso) y de GPUI (plan, permiso) en `docs/evidence/tarjeta-peticion/`.
