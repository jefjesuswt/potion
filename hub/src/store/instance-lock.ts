import { closeSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeSync } from "node:fs";
import { dirname } from "node:path";

/** Un candado tomado (o noop para bases efímeras). Soltarlo al cerrar el hub y al salir del proceso. */
export type InstanceLock = { readonly path: string; release(): void };

/** Lo que se guarda en `<db>.lock`: además del pid, su arranque y el boot, para detectar un pid reutilizado. */
type LockInfo = { v: 2; pid: number; start?: string; boot?: string };

/** Para tests: se puede inyectar el lector de arranque y el de vida del proceso. */
export type LockProbe = {
  startOf?: (pid: number) => string | undefined;
  pidAlive?: (pid: number) => boolean;
};

const NOOP: InstanceLock = { path: ":memory:", release() {} };

export class InstanceLockError extends Error {
  constructor(message: string, readonly path: string) {
    super(message);
    this.name = "InstanceLockError";
  }
}

/**
 * Un solo hub por base de datos. La crea con O_EXCL, así que dos procesos que arrancan a la vez no pueden
 * pasar los dos. Se toma **antes** de abrir/migrar la base y de `runStartupMaintenance`: si otro hub sigue
 * vivo, este ni la toca.
 *
 * Guarda pid + arranque + boot para no confundir un pid reutilizado. Si el arranque del otro proceso no se
 * puede leer (fuera de Linux, sin /proc o sin permiso), no se da por tomado a ciegas: se respeta solo si el
 * pid sigue vivo.
 */
export function acquireInstanceLock(dbPath: string, probe: LockProbe = {}): InstanceLock {
  if (!dbPath || dbPath === ":memory:") return NOOP;
  mkdirSync(dirname(dbPath), { recursive: true });
  const path = `${dbPath}.lock`;
  const startOf = probe.startOf ?? procStart;
  const alive = probe.pidAlive ?? pidAlive;
  const self: LockInfo = { v: 2, pid: process.pid, start: startOf(process.pid), boot: bootId() };

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const fd = openSync(path, "wx", 0o600);
      writeSync(fd, JSON.stringify(self));
      closeSync(fd);
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        process.off("exit", release);
        try {
          unlinkSync(path);
        } catch {
          /* otro ya lo borró */
        }
      };
      process.on("exit", release);
      return { path, release };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const holder = readHolder(path);
      if (holder && isHeld(holder, { startOf, pidAlive: alive, self })) {
        throw new InstanceLockError(`Another Potion hub (pid ${holder.pid}) is already using ${dbPath}.`, path);
      }
      // Huérfano. Se mueve con rename atómico (nunca se borra por ruta: otro pudo crear el suyo entre
      // nuestra lectura y el borrado) y se comprueba que lo movido era el candado que juzgamos muerto.
      const again = readHolder(path);
      if (!sameHolder(again, holder)) {
        Bun.sleepSync(1); // lo reemplazó otro proceso en la carrera: se vuelve a mirar
        continue;
      }
      const trash = `${path}.stale-${process.pid}-${Math.random().toString(36).slice(2)}`;
      try {
        renameSync(path, trash);
      } catch {
        continue; // otro lo movió/limpió primero
      }
      if (!sameHolder(readHolder(trash), holder)) {
        // En la ventana se creó un candado nuevo y nos lo llevamos: devolverlo (link atómico si sigue libre).
        try {
          linkSync(trash, path);
        } catch {
          /* otra carrera extrema lo ocupó: no se borra el candado vivo */
        }
        try {
          unlinkSync(trash);
        } catch {
          /* ya no está */
        }
        Bun.sleepSync(1);
        continue;
      }
      try {
        unlinkSync(trash); // era el huérfano que leímos; ya no está en `path`
      } catch {
        /* otro ya lo borró */
      }
    }
  }
  throw new InstanceLockError(`Could not take the hub lock for ${dbPath}.`, path);
}

function sameHolder(a: LockInfo | undefined, b: LockInfo | undefined): boolean {
  if (!a || !b) return a === b;
  return a.v === b.v && a.pid === b.pid && a.start === b.start && a.boot === b.boot;
}

function isHeld(info: LockInfo, probe: { startOf: (pid: number) => string | undefined; pidAlive: (pid: number) => boolean; self: LockInfo }): boolean {
  if (info.boot && probe.self.boot && info.boot !== probe.self.boot) return false; // otro arranque del sistema
  if (!probe.pidAlive(info.pid)) return false;
  // Sin arranque legible no se puede distinguir un pid reutilizado: manda solo si el pid sigue vivo.
  if (!info.start) return true;
  const actual = probe.startOf(info.pid);
  return actual ? info.start === actual : true;
}

/** Lee el candado; cualquier archivo que no sea de esta versión (o esté roto) es huérfano. */
function readHolder(path: string): LockInfo | undefined {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<LockInfo>;
    if (parsed?.v === 2 && Number.isInteger(parsed.pid) && parsed.pid! > 0) return parsed as LockInfo;
  } catch {
    /* JSON roto: huérfano */
  }
  return undefined;
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Campo 22 de /proc/<pid>/stat: instante de arranque. undefined fuera de Linux o si ya no existe. */
function procStart(pid: number): string | undefined {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const end = stat.lastIndexOf(")");
    if (end < 0) return undefined;
    return stat.slice(end + 2).trim().split(/\s+/)[19];
  } catch {
    return undefined;
  }
}

function bootId(): string | undefined {
  try {
    return readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
  } catch {
    return undefined;
  }
}
