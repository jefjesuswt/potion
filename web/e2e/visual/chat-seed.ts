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

const SESSIONS: Array<{ id: string; persona: string; title: string; state: string; events: Ev[] }> = [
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
];

export function seedChat(home: string): void {
  const now = Date.now();
  const env = "/home/user/coding/demo-app";
  const sql: string[] = [];
  for (const s of SESSIONS) {
    sql.push(`DELETE FROM events WHERE session_id = ${q(s.id)};`, `DELETE FROM sessions WHERE id = ${q(s.id)};`);
    const at = now - 60_000;
    sql.push(
      `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES (${q(s.id)}, ${q(s.persona)}, 'persona', 'claude', NULL, ${q(env)}, ${q(env)}, 'you', ${q(s.title)}, ${q(s.state)}, NULL, NULL, 'haiku', 'medium', 'default', ${at - 300_000}, ${at}, 0);`,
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
