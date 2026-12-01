import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DomainError } from "../shared/domain-error.ts";
import { formatIssues } from "../shared/format-issues.ts";
import { MEMORY_MAX, type LooseRuntime, type PersonaProfile } from "../protocol/index.ts";
import { buildLoosePersona, isLoosePersonaId, looseRuntimeOf } from "./loose-personas.ts";
import { PersonaConfig, type Persona } from "./persona.ts";

/** persona.yaml ilegible, con esquema inválido o con un id que no coincide con su carpeta. */
export class PersonaError extends DomainError {
  constructor(message: string) {
    super("invalid_persona", message);
  }
}

/**
 * Lee las personas de `<personasDir>/<id>/{persona.yaml, soul.md, memory/MEMORY.md}`.
 * Se lee del disco en cada llamada: editar un soul.md se refleja en la siguiente sesión sin reiniciar el hub.
 */
export class PersonaRepository {
  constructor(
    private readonly personasDir: string,
    /** Se llama por cada persona que se omite de `list()` por estar mal formada. */
    private readonly onInvalid: (error: PersonaError) => void = (e) => console.warn(`[personas] omitida: ${e.message}`),
    /** Runtimes instalados: habilita `loose-<runtime>` en `get()` (nunca en `list()`). */
    private readonly installedRuntimes: () => Iterable<string> = () => [],
    /** Modelo por defecto del usuario para una sesión suelta de ese runtime. */
    private readonly defaultModel: (runtime: LooseRuntime) => string = () => "default",
  ) {}

  list(): Persona[] {
    if (!existsSync(this.personasDir)) return [];
    return readdirSync(this.personasDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(this.personasDir, d.name, "persona.yaml")))
      .flatMap((d) => {
        try {
          return [this.load(d.name)];
        } catch (err) {
          if (!(err instanceof PersonaError)) throw err;
          this.onInvalid(err);
          return [];
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  get(id: string): Persona | null {
    const looseRuntime = looseRuntimeOf(id);
    if (looseRuntime) {
      for (const rt of this.installedRuntimes()) {
        if (rt === looseRuntime) return buildLoosePersona(looseRuntime, this.defaultModel(looseRuntime));
      }
      return null;
    }
    if (!/^[a-z0-9-]+$/.test(id)) return null;
    return existsSync(join(this.personasDir, id, "persona.yaml")) ? this.load(id) : null;
  }

  /** Perfil editable: persona.yaml más soul.md y MEMORY.md. Las personas sueltas no se editan. */
  profile(id: string): PersonaProfile | null {
    if (isLoosePersonaId(id)) return null;
    const p = this.get(id);
    if (!p) return null;
    const { dir: _d, memoryDir: _m, soul, memoryIndex, loose: _l, ...config } = p;
    return { ...config, soul, memory: memoryIndex };
  }

  /**
   * Escribe la persona. `create` exige que no exista; si no, que exista. persona.yaml se reescribe
   * entero: los comentarios a mano se pierden (ponytail: aceptable mientras se edite desde la app).
   */
  save(profile: PersonaProfile, create: boolean): Persona {
    const { soul, memory, ...raw } = profile;
    if (isLoosePersonaId(raw.id)) {
      throw new PersonaError(`"${raw.id}" is reserved for loose sessions.`);
    }
    if (memory.length > MEMORY_MAX) {
      throw new DomainError("memory_full", `MEMORY.md is full: ${MEMORY_MAX} characters max. Delete what's least useful.`);
    }
    const config = PersonaConfig.parse(raw);
    const dir = join(this.personasDir, config.id);
    const exists = existsSync(join(dir, "persona.yaml"));
    if (create && exists) throw new PersonaError(`There is already a persona "${config.id}".`);
    if (!create && !exists) throw new PersonaError(`No persona "${config.id}".`);
    mkdirSync(join(dir, "memory"), { recursive: true });
    const clean = Object.fromEntries(Object.entries(config).filter(([, v]) => v !== undefined));
    writeFileSync(join(dir, "persona.yaml"), Bun.YAML.stringify(clean, null, 2));
    writeFileSync(join(dir, "soul.md"), `${soul.trim()}\n`);
    writeFileSync(join(dir, "memory", "MEMORY.md"), `${memory.trim()}\n`);
    return this.load(config.id);
  }

  private load(dirName: string): Persona {
    const dir = join(this.personasDir, dirName);
    const config = parsePersonaConfig(dirName, join(dir, "persona.yaml"));
    if (config.id !== dirName) throw new PersonaError(`persona.yaml of "${dirName}" declares id "${config.id}"`);
    const memoryDir = join(dir, "memory");
    mkdirSync(memoryDir, { recursive: true });
    return {
      ...config,
      dir,
      memoryDir,
      soul: readOptional(join(dir, "soul.md")),
      memoryIndex: readOptional(join(memoryDir, "MEMORY.md")),
    };
  }
}

function readOptional(path: string): string {
  return existsSync(path) ? readFileSync(path, "utf8").trim() : "";
}

function parsePersonaConfig(dirName: string, file: string): PersonaConfig {
  let raw: unknown;
  try {
    raw = Bun.YAML.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new PersonaError(`persona.yaml of "${dirName}" is not valid YAML: ${(err as Error).message}`);
  }
  const result = PersonaConfig.safeParse(raw);
  if (!result.success) throw new PersonaError(`persona.yaml of "${dirName}" is invalid: ${formatIssues(result.error)}`);
  return result.data;
}
