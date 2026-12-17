// Ejecuta `run` de uno en uno. Lo que llega mientras tanto se funde en un solo
// valor pendiente (por defecto, el último): nunca se acumula trabajo.
export function latestOnly<T>(run: (value: T) => Promise<unknown>, merge: (pending: T, next: T) => T = (_, next) => next): (value: T) => void {
  let busy = false;
  let pending: { value: T } | null = null;
  const drain = async () => {
    busy = true;
    while (pending) {
      const { value } = pending;
      pending = null;
      await run(value).catch(() => undefined);
    }
    busy = false;
  };
  return (value) => {
    pending = { value: pending ? merge(pending.value, value) : value };
    if (!busy) void drain();
  };
}
