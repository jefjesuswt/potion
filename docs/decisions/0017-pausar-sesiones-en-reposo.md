# 0017 — Pausar sesiones en reposo para dejar hueco

Fecha: 2026-11-23. Estado: aceptada.

## Contexto

En la prueba en el Pixel (0010), Ada y Vera se quedaron en `queued`: dos sesiones de Kai ocupaban los dos huecos (`maxConcurrentSessions = 2`) aunque estaban en reposo, esperando a que se les escribiera. Un hueco solo se liberaba al detener una sesión o al morir su proceso, así que la cola no avanzaba nunca sola.

## Decisión

- Una sesión `idle` viva que cuenta para el límite se puede **pausar**: el hub la detiene (`stop` sin drenar la cola) y avisa con un `notice` («paused to free a slot. Write to it to resume»). Conserva `runtimeSessionId`, así que escribirle la reanuda (`liveOrResume`), como cualquier sesión detenida.
- Se pausa la que lleva más tiempo quieta (`updatedAt` más antiguo).
- Se pausa al **arrancar** una sesión sin hueco, al **reanudar** una sesión detenida sin hueco y al **drenar la cola** cuando hay sesiones esperando.
- La cola también se drena **al terminar un turno**: la sesión que queda en reposo es justo el hueco que la cola espera.
- Si todas las sesiones trabajan, no se pausa nada: la nueva queda en cola (o `capacity` al reanudar).

## Consecuencias

- Pausar cuesta un arranque en frío (~230 MB y unos segundos) cuando vuelves a una sesión pausada.
- Se pausa al instante, sin margen de reposo. Si el coordinador y sus workers se turnan tanto que se pausan entre sí, añadir un margen mínimo antes de pausar (`ponytail:` en `session-service.ts`).
- Tests: `hub/test/concurrency.test.ts` («pausar sesiones en reposo para dejar hueco»). Los tests de cola ocupan el hueco con una sesión con turno en curso.
