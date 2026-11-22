import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DomainError } from "../shared/domain-error.ts";
import { formatIssues } from "../shared/format-issues.ts";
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
    if (!/^[a-z0-9-]+$/.test(id)) return null;
    return existsSync(join(this.personasDir, id, "persona.yaml")) ? this.load(id) : null;
  }

  private load(dirName: string): Persona {
    const dir = join(this.personasDir, dirName);
    const config = parsePersonaConfig(dirName, join(dir, "persona.yaml"));
    if (config.id !== dirName) throw new PersonaError(`persona.yaml de "${dirName}" declara id "${config.id}"`);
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
    throw new PersonaError(`persona.yaml de "${dirName}" no es YAML válido: ${(err as Error).message}`);
  }
  const result = PersonaConfig.safeParse(raw);
  if (!result.success) throw new PersonaError(`persona.yaml de "${dirName}" inválido: ${formatIssues(result.error)}`);
  return result.data;
}
