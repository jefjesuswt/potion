// Conversaciones de las capturas Compose del chat (docs/visual/compose/chat-*.png)
// sobre el hub de compose-hub.ts: «Contar commits» parada (chat-tools) y viva
// (chat-streaming), «Qué verificamos» con AskUserQuestion pendiente
// (chat-clarify) y «De qué va demo-app» con el encargo de Ada y un aviso de
// Potion (chat-agent-notice). Sustituye los eventos que siembra compose-hub.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

type Ev = Record<string, unknown>;
const q = (v: string | null) => (v === null ? "NULL" : `'${v.replace(/'/g, "''")}'`);

const T1 = [
  { kind: "user_message", text: "Ejecuta git log --oneline con Bash y dime cuántos commits hay.", mode: "steer" },
  { kind: "tool_use", toolUseId: "t1", name: "Bash", summary: "Bash · git log --oneline", input: { command: "git log --oneline" } },
  { kind: "tool_result", toolUseId: "t1", isError: false, summary: "cd9e21c Primera versión de demo-app", output: "cd9e21c Primera versión de demo-app" },
  { kind: "tool_use", toolUseId: "t2", name: "Bash", summary: "Bash · git log --oneline | wc -l", input: { command: "git log --oneline | wc -l" } },
  { kind: "tool_result", toolUseId: "t2", isError: false, summary: "1", output: "1" },
  {
    kind: "text",
    messageId: "m1",
    text: "Hay **1 commit** en este worktree:\n\n```\ncd9e21c Primera versión de demo-app\n```\n\nLo ejecuté ahora, así que es el resultado actual. Una sesión anterior del recall decía 2 commits, pero no coincide con lo que veo aquí.",
  },
  { kind: "turn_end", outcome: "success", numTurns: 3, costUsd: 0.012, usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 } },
  { kind: "user_message", text: "y quien es el autor", mode: "steer" },
  { kind: "tool_use", toolUseId: "t3", name: "Bash", summary: "Bash · git log -1 --format='%an <%ae>%n%ad'", input: { command: "git log -1 --format='%an <%ae>%n%ad'" } },
  { kind: "tool_result", toolUseId: "t3", isError: false, summary: "Demo <demo@example.com>", output: "Demo <demo@example.com>\nWed Dec 9 20:12:03 2026 -0400" },
];
const T2_END = [
  { kind: "text", messageId: "m2", text: "El autor del commit `cd9e21c` es **Demo** (`demo@example.com`), con fecha del 9 de diciembre de 2026." },
  { kind: "turn_end", outcome: "success", numTurns: 2, costUsd: 0.009, usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 } },
];

const ASK_INPUT = {
  questions: [
    {
      question: "¿Qué plataforma quieres verificar?",
      header: "Plataforma",
      multiSelect: false,
      options: [
        { label: "Android", description: "Verificar la app Android con la skill verify-potion-android (emulador compartido emulator-5556, por turnos con kvm-turn)." },
        { label: "Escritorio", description: "Verificar la app de escritorio con la skill verify-potion-desktop." },
      ],
    },
  ],
};

const SESSIONS: Array<{ id: string; persona: string; title: string; state: string; events: Ev[]; parent?: string; startedBy?: string; at?: number }> = [
  { id: "s-commits", persona: "kai", title: "Contar commits", state: "stopped", events: [...T1, ...T2_END] },
  { id: "s-commits-live", persona: "kai", title: "Contar commits", state: "running", events: T1 },
  {
    id: "s-verify",
    persona: "vera",
    title: "Qué verificamos",
    state: "waiting_permission",
    events: [
      { kind: "user_message", text: "Antes de hacer nada, pregúntame con AskUserQuestion qué plataforma quiero verificar: Android o escritorio. Espera mi respuesta.", mode: "queue" },
      { kind: "tool_use", toolUseId: "ask1", name: "AskUserQuestion", summary: `AskUserQuestion · ${JSON.stringify(ASK_INPUT)}`.slice(0, 160), input: ASK_INPUT },
    ],
  },
  {
    id: "s-demo",
    persona: "kai",
    title: "De qué va demo-app",
    state: "idle",
    events: [
      { kind: "user_message", text: "Lee README.md y dime de que va el proyecto.", mode: "steer" },
      { kind: "user_message", text: "Implementa la tarjeta card-3 con el TextField compartido.", mode: "queue", from: { kind: "agent", sessionId: "s-kai-login", personaId: "ada" } },
      { kind: "user_message", text: "[potion] «Kai · pantalla de login» (s-kai-login) finished a turn: success.\nHecho. Formulario con el TextField compartido y tests en verde.", mode: "queue", from: { kind: "potion", topic: "child_turn" } },
    ],
  },
  // Sin pareja Compose (J3, FAIL de gum): herramientas de Potion, delegación,
  // input anidado (TodoWrite/MultiEdit), un grupo de 3 y la franja de hilos.
  {
    id: "s-tools",
    persona: "kai",
    title: "Herramientas",
    state: "idle",
    events: [
      { kind: "user_message", text: "Ordena el trabajo y mueve la tarjeta.", mode: "steer" },
      { kind: "tool_use", toolUseId: "p1", name: "TodoWrite", summary: 'TodoWrite · {"todos":[{"content":"Fix the header"', input: { todos: [{ content: "Fix the header", status: "in_progress" }, { content: "Run tests", status: "pending" }] } },
      { kind: "tool_result", toolUseId: "p1", isError: false, summary: "ok", output: "Todos updated" },
      { kind: "text", messageId: "mt1", text: "Hecho el plan." },
      { kind: "tool_use", toolUseId: "p2", name: "mcp__potion__card_move", summary: 'mcp__potion__card_move · {"cardId":"c1","to":"review"}', input: { cardId: "c1", to: "review", reason: "Gates green" } },
      { kind: "tool_result", toolUseId: "p2", isError: false, summary: "ok", output: "moved" },
      { kind: "tool_use", toolUseId: "p3", name: "Task", summary: "Task · Find the flaky test", input: { description: "Find the flaky test", prompt: "Look at e2e" } },
      { kind: "tool_result", toolUseId: "p3", isError: false, summary: "done", output: "Found it" },
      { kind: "tool_use", toolUseId: "g1", name: "Bash", summary: "Bash · ls", input: { command: "ls" } },
      { kind: "tool_result", toolUseId: "g1", isError: false, summary: "a", output: "a.ts" },
      { kind: "tool_use", toolUseId: "g2", name: "Read", summary: "Read · a.ts", input: { file_path: "a.ts" } },
      { kind: "tool_result", toolUseId: "g2", isError: false, summary: "1 line", output: "export {}" },
      { kind: "tool_use", toolUseId: "g3", name: "MultiEdit", summary: "MultiEdit · a.ts", input: { file_path: "a.ts", edits: [{ old_string: "x", new_string: "y", replace_all: false }] } },
      { kind: "tool_result", toolUseId: "g3", isError: true, summary: "failed", output: "String not found" },
      { kind: "user_message", text: "Ya está la pantalla de login.", mode: "queue", from: { kind: "agent", sessionId: "s-th-ada", personaId: "ada" } },
      { kind: "turn_end", outcome: "success", numTurns: 4, costUsd: 0.03, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 } },
    ],
  },
  { id: "s-th-ada", persona: "ada", title: "pantalla de login", state: "idle", parent: "s-tools", startedBy: "agent", at: -1_000, events: [] },
  { id: "s-th-1", persona: "rex", title: "revisar el diff", state: "idle", parent: "s-tools", startedBy: "agent", at: -2_000, events: [] },
  { id: "s-th-2", persona: "vera", title: "verificar login", state: "idle", parent: "s-tools", startedBy: "agent", at: -3_000, events: [] },
  { id: "s-th-3", persona: "rex", title: "segunda revisión", state: "idle", parent: "s-tools", startedBy: "agent", at: -4_000, events: [] },
  { id: "s-th-4", persona: "vera", title: "verificar de nuevo", state: "idle", parent: "s-tools", startedBy: "agent", at: -5_000, events: [] },
  // Revisión del hub sin padre: abre el detalle (no el hilo) y deja anotar.
  { id: "s-review", persona: "rex", title: "Revisión de la tarjeta", state: "stopped", startedBy: "review", events: [{ kind: "user_message", text: "Revisa la tarjeta.", mode: "steer", from: { kind: "potion", topic: "review" } }] },
];

export function seedChat(home: string): void {
  const now = Date.now();
  const env = "/home/user/coding/demo-app";
  const sql: string[] = [];
  for (const s of SESSIONS) {
    sql.push(`DELETE FROM events WHERE session_id = ${q(s.id)};`, `DELETE FROM sessions WHERE id = ${q(s.id)};`);
    const at = now - 60_000 + (s.at ?? 0);
    sql.push(
      `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES (${q(s.id)}, ${q(s.persona)}, 'persona', 'claude', NULL, ${q(env)}, ${q(env)}, ${q(s.startedBy ?? "you")}, ${q(s.title)}, ${q(s.state)}, NULL, ${q(s.parent ?? null)}, 'haiku', 'medium', 'default', ${at - 300_000}, ${at}, 0);`,
    );
    s.events.forEach((e, n) => {
      sql.push(`INSERT INTO events (session_id, ts, event) VALUES (${q(s.id)}, ${at - 120_000 + n * 1000}, ${q(JSON.stringify(e))});`);
    });
  }
  const set = {
    id: "qs-1",
    sessionId: "s-verify",
    personaId: "vera",
    source: "ask",
    toolUseId: "ask1",
    questions: [
      {
        id: "q1",
        title: "¿Qué plataforma quieres verificar?",
        header: "Plataforma",
        options: [
          { id: "android", text: "Android", detail: ASK_INPUT.questions[0]!.options[0]!.description },
          { id: "escritorio", text: "Escritorio", detail: ASK_INPUT.questions[0]!.options[1]!.description },
        ],
      },
    ],
    status: "pending",
    answers: null,
    createdAt: now - 100_000,
    resolvedAt: null,
  };
  sql.push(
    `DELETE FROM question_sets WHERE id = 'qs-1';`,
    `INSERT INTO question_sets (id, session_id, source, status, data, created_at) VALUES ('qs-1', 's-verify', 'ask', 'pending', ${q(JSON.stringify(set))}, ${set.createdAt});`,
  );
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
}
