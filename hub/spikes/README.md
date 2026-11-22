# Spikes de la fase 0

Son experimentos con el Agent SDK. Los resultados y las decisiones están en [docs/decisions/0001-fase-0-spikes.md](../../docs/decisions/0001-fase-0-spikes.md).

Gastan cuota de tu suscripción (poca: usan `haiku`). Ejecútalos desde `hub/`:

```bash
npx tsx spikes/01-steer.ts next     # o: later
npx tsx spikes/02-interrupt.ts call # o: now
npx tsx spikes/03-permissions.ts
npx tsx spikes/04-sessions.ts
```

Los logs completos quedan en `spikes/out/*.jsonl` y los archivos de prueba en `spikes/.sandbox/`. Ninguno de los dos se versiona.
