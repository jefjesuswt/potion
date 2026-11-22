import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";

/** Token de emparejamiento app ↔ hub. Se genera una vez (256 bits) y se guarda con permisos 0600. */
export class TokenStore {
  private constructor(readonly token: string) {}

  static loadOrCreate(path: string): TokenStore {
    if (existsSync(path)) return new TokenStore(readFileSync(path, "utf8").trim());
    mkdirSync(dirname(path), { recursive: true });
    const token = randomBytes(32).toString("hex");
    writeFileSync(path, token + "\n", { mode: 0o600 });
    chmodSync(path, 0o600);
    return new TokenStore(token);
  }

  static fixed(token: string): TokenStore {
    return new TokenStore(token);
  }

  verify(candidate: string): boolean {
    const a = Buffer.from(candidate);
    const b = Buffer.from(this.token);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
