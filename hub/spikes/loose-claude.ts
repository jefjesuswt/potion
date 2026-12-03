// Spike 0046 (phase 1): can the hub list, read, fork and continue plain Claude Code sessions?
//   bun spikes/loose-claude.ts <project-dir>
// Uses the installed Agent SDK. Forks an OLD session (not one in use), continues the copy with one short Haiku turn,
// checks the original file did not change, then deletes the copy.
import { statSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { deleteSession, forkSession, getSessionMessages, listSessions, query } from "@anthropic-ai/claude-agent-sdk";

const dir = process.argv[2] ?? process.cwd();
const ago = (ms: number) => `${Math.round((Date.now() - ms) / 3_600_000)} h`;

// 1. List: this project, and the whole machine.
const here = await listSessions({ dir, limit: 5 });
console.log(`listSessions({dir}) → ${here.length} (of this project):`);
for (const s of here) console.log(`  ${s.sessionId.slice(0, 8)} · ${ago(s.lastModified)} · ${s.gitBranch ?? "-"} · ${(s.customTitle ?? s.summary ?? s.firstPrompt ?? "").slice(0, 60)}`);
const all = await listSessions();
console.log(`listSessions() → ${all.length} on this machine, in ${new Set(all.map((s) => s.cwd)).size} folders`);

// 2. Read one.
if (here[0]) {
  const msgs = await getSessionMessages(here[0].sessionId, { dir, limit: 20 });
  const kinds = msgs.reduce<Record<string, number>>((a, m) => ((a[(m as { type: string }).type] = (a[(m as { type: string }).type] ?? 0) + 1), a), {});
  console.log(`getSessionMessages(first, limit 20) → ${msgs.length}: ${JSON.stringify(kinds)}`);
}

// 3. Fork an old, small session (older than a day, so nobody is writing it) and continue the copy.
const old = all
  .filter((s) => s.cwd && Date.now() - s.lastModified > 86_400_000 && (s.fileSize ?? 0) > 0)
  .sort((a, b) => (a.fileSize ?? 0) - (b.fileSize ?? 0))[0];
if (!old?.cwd) throw new Error("no old session to fork");
const slug = old.cwd.replace(/[/.]/g, "-");
const originalFile = join(homedir(), ".claude/projects", slug, `${old.sessionId}.jsonl`);
const before = statSync(originalFile);
const { sessionId: copy } = await forkSession(old.sessionId, { dir: old.cwd, title: "spike 0046 (copy)" });
console.log(`forkSession(${old.sessionId.slice(0, 8)}) → copy ${copy.slice(0, 8)} in ${old.cwd}`);

let answer = "";
for await (const m of query({
  prompt: "Responde solo con la palabra: ok",
  options: { resume: copy, cwd: old.cwd, model: "haiku", maxTurns: 1, settingSources: ["user", "project", "local"] },
})) {
  if (m.type === "assistant") for (const c of m.message.content) if (c.type === "text") answer += c.text;
  if (m.type === "result") console.log(`continue the copy → "${answer.trim()}" (session ${m.session_id.slice(0, 8)}, $${m.total_cost_usd.toFixed(4)})`);
}
const after = statSync(originalFile);
console.log(`original unchanged: ${before.size === after.size && before.mtimeMs === after.mtimeMs} (size ${before.size} → ${after.size})`);
const copyMsgs = await getSessionMessages(copy, { dir: old.cwd });
console.log(`copy now has ${copyMsgs.length} messages`);

await deleteSession(copy, { dir: old.cwd });
console.log(`copy deleted: ${!(await listSessions({ dir: old.cwd })).some((s) => s.sessionId === copy)}`);
process.exit(0);
