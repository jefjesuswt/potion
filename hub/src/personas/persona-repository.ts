import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PersonaConfig, type Persona } from "./persona.ts";

/**
 * Lee las personas de `<personasDir>/<id>/{persona.yaml, soul.md, memory/MEMORY.md}`.
 * Se lee del disco en cada llamada: editar un soul.md se refleja en la siguiente sesión sin reiniciar el hub.
 */
export class PersonaRepository {
  constructor(private readonly personasDir: string) {}

  list(): Persona[] {
    if (!existsSync(this.personasDir)) return [];
    return readdirSync(this.personasDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(this.personasDir, d.name, "persona.yaml")))
      .map((d) => this.load(d.name))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  get(id: string): Persona | null {
    if (!/^[a-z0-9-]+$/.test(id)) return null;
    return existsSync(join(this.personasDir, id, "persona.yaml")) ? this.load(id) : null;
  }

  private load(dirName: string): Persona {
    const dir = join(this.personasDir, dirName);
    const config = PersonaConfig.parse(Bun.YAML.parse(readFileSync(join(dir, "persona.yaml"), "utf8")));
    if (config.id !== dirName) throw new Error(`persona.yaml de "${dirName}" declara id "${config.id}"`);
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
