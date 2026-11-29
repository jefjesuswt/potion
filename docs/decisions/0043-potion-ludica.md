# 0043 — Potion lúdica: trabajar se siente un poco como jugar

> **Dirección prioritaria para las próximas versiones.** El usuario pidió anotarla y enfatizarla. Antes de diseñar o pulir una pantalla, léela.

## Contexto

Potion ya funciona como herramienta: chat con agentes, tablero, memoria, rutinas. Pero hay momentos áridos. Leer un `.md` larguísimo, revisar aprendizajes, esperar a que un agente termine. Y hay acciones que pasan en silencio: al guardar MEMORY.md en Android no aparece ninguna confirmación, aunque se guarda.

El usuario quiere que la app sea **un poco lúdica**: que a ratos se sienta como un videojuego sencillo, con **logros, recompensas, puntos de experiencia, niveles, clases y roleplay**, adaptados a una herramienta de trabajo. Debe tomar lo que hace entretenidos (y algo adictivos) ciertos minijuegos, **sin hacer perder la atención**. El objetivo es que el trabajo largo sea más llevadero, no convertirlo en un juego.

## Decisión

Potion incorpora una capa lúdica ligera, encima del trabajo y nunca en su camino.

### Principios
1. **El juego acompaña, no interrumpe.** Nada de modales, sonidos ni animaciones largas que corten el flujo. El feedback es breve (menos de 1 s), en el borde de la pantalla o en la propia fila.
2. **Cada acción importante tiene respuesta.** Guardar, aprobar, terminar un turno, que una tarjeta pase a verified: siempre hay una confirmación visible, y a veces con gracia.
3. **Se recompensa el progreso real**, no el tiempo en la app. La experiencia sale de trabajo hecho (tarjetas verificadas, gates en verde, aprendizajes revisados, documentos leídos hasta el final), nunca de abrir la app o de hacer clics.
4. **Las personas son los personajes.** Ya tienen mascota, sombrero y expresiones. Son la base natural para clases (coordinador, worker, verificador y revisor como «clases»), niveles y roleplay.
5. **Siempre se puede apagar o bajar** (Ajustes → General → «Modo lúdico»: completo, sutil, apagado). Apagado sigue mostrando las confirmaciones normales del principio 2.
6. **Los dos clientes tienen paridad.** Como todo lo demás: primero el contrato en `docs/features/`, y después Android y GPUI.

### Ideas para empezar (por orden de valor y coste)
1. **Confirmaciones con personalidad.** La mascota reacciona al guardar o aprobar. Arregla de paso el caso de MEMORY.md sin confirmación.
2. **Lectura con progreso.** En `.md` largos (planes, artefactos, MEMORY.md): barra de lectura, «capítulos» marcados al pasar, y un pequeño premio al llegar al final.
3. **Experiencia y nivel por persona.** Las personas suben de nivel con el trabajo verificado que hacen. Se ve en su ficha y en la barra lateral.
4. **Logros.** Hitos discretos: primera tarjeta verificada, 10 gates seguidos en verde, memoria compactada sin perder nada… Una sección «Logros» en Ajustes.
5. **Roles propios.** El usuario crea sus roles (y con ellos sus clases: nombre, icono, sombrero, voz); nada de cuatro roles fijos en el código. Detalle en `docs/features/ludico.md`, fase 3.
6. **Rachas y misiones del día** (opcional, modo completo): «revisa 3 aprendizajes», «cierra una tarjeta en review».

### Fuera de alcance
- Mecánicas que premien estar más tiempo en la app, notificaciones para «volver a jugar», o cualquier cosa que compita con la atención del trabajo.
- Monetización o rankings entre usuarios.

## Consecuencias
- Cada feature nueva se pregunta: «¿qué momento de esta pantalla merece respuesta o progreso?».
- El hub tendrá que llevar la cuenta de experiencia y logros por persona (en el store, con eventos), para que el móvil y el escritorio vean lo mismo.
- Antes de implementar hace falta un contrato `docs/features/ludico.md` con estados, textos y test tags.
