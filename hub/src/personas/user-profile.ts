import { existsSync, readFileSync, writeFileSync } from "node:fs";

/** USER.md en la carpeta de Potion: el perfil del usuario que comparten todas las personas. */
export class UserProfileFile {
  constructor(private readonly path: string) {}

  read(): string {
    return existsSync(this.path) ? readFileSync(this.path, "utf8").trim() : "";
  }

  /** El tope (USER_MAX) lo valida el protocolo antes de llegar aquí. */
  write(text: string): void {
    writeFileSync(this.path, `${text.trim()}\n`);
  }
}
