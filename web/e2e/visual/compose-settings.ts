// Datos de Ajustes como los de las capturas de Compose (settings-*.png):
// USER.md de Ana (151 caracteres), MEMORY.md de Ada 104, Kai 16, Rex 16 y
// Vera 53; Kai con las reglas de permisos-persona.md, y propuestas de reflect
// (ajustes.md: Kai con 2 pendientes y Ada con 1, una de Kai compacta 2 líneas).
// El hub lee personas y USER.md del disco en cada llamada: basta con escribir.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const USER_TEXT =
  "Soy Ana, desarrolladora. Prefiero respuestas cortas y en español. Trabajo con Kotlin, Rust y TypeScript. Antes de dar algo por hecho, quiero evidencia.";

const MEMORY: Record<string, string> = {
  ada: "- Reparte las tarjetas por feature.\n- Pide evidencia antes de mover a review.\n- Ana prefiere respuestas cortas.",
  kai: "- Usa bun test.",
  rex: "- Mira el diff.",
  vera: "- Verifica con capturas.\n- No te fíes del worker.",
};

const KAI_YAML =
  "id: kai\nname: Kai\nrole: worker\ncolor: teal\nruntime: claude\nmodel: haiku\npermissionMode: default\nreflect: true\n" +
  "tools:\n  allow: [Read, Grep, Glob, mcp__potion__board_get]\n  deny: ['Bash(git push *)', 'Bash(rm -rf *)']\n";

export function seedSettings(home: string): void {
  writeFileSync(join(home, "USER.md"), `${USER_TEXT}\n`);
  for (const [id, text] of Object.entries(MEMORY)) {
    mkdirSync(join(home, "personas", id, "memory"), { recursive: true });
    writeFileSync(join(home, "personas", id, "memory", "MEMORY.md"), `${text}\n`);
  }
  writeFileSync(join(home, "personas", "kai", "persona.yaml"), KAI_YAML);
  const now = Date.now();
  const proposals = [
    { id: "mp-kai-1", personaId: "kai", line: "- Run bun test before asking for review.", reason: "The gate failed twice for a missing test run." },
    { id: "mp-kai-2", personaId: "kai", line: "- Stop Gradle after each batch of builds.", reason: "Frees RAM on the shared machine.",
      replaces: ["- Parar Gradle después de compilar.", "- Cerrar daemons de Gradle."] },
    { id: "mp-ada-1", personaId: "ada", line: "- Split cards by feature map.", reason: "Reviewers asked for one feature per card." },
  ];
  const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
  const sql = proposals.map((p, i) => {
    const data = { ...p, sessionId: "s-commits", status: "pending", createdAt: now - i * 60_000, resolvedAt: null };
    return `INSERT INTO memory_proposals (id, persona_id, session_id, status, data, created_at) VALUES (${q(p.id)}, ${q(p.personaId)}, 's-commits', 'pending', ${q(JSON.stringify(data))}, ${data.createdAt});`;
  });
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
}
