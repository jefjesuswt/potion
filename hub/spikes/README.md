# Spikes de la fase 0

Son experimentos con el Agent SDK. Los resultados y las decisiones están en [docs/decisions/0001-fase-0-spikes.md](../../docs/decisions/0001-fase-0-spikes.md).

Gastan cuota de tu suscripción (poca: usan `haiku`). Ejecútalos desde `hub/`:

```bash
bun spikes/01-steer.ts next     # o: later
bun spikes/02-interrupt.ts call # o: now
bun spikes/03-permissions.ts
bun spikes/04-sessions.ts
```

Los logs completos quedan en `spikes/out/*.jsonl` y los archivos de prueba en `spikes/.sandbox/`. Ninguno de los dos se versiona.
