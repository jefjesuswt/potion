import type { HubBus } from "../hub-events.ts";
import type { Actor, SessionSummary } from "../protocol/index.ts";
import { DEBATE_MAX_TURNS, type Debate, type DebateEnd } from "../protocol/debate.ts";
import { DomainError } from "../shared/domain-error.ts";
import { openingPrompt, turnPrompt, type Member } from "./debate-prompts.ts";
import { afterTurn, readTurn, starterOf } from "./debate-rules.ts";

export class DebateError extends DomainError {}

/** Lo que el debate necesita de las sesiones y las personas. */
export type DebateDeps = {
  sessions: {
    start(input: { personaId: string; projectDir?: string; title: string; text: string }, actor: Actor): SessionSummary;
    send(sessionId: string, text: string, mode: "steer" | "queue", actor: Actor): void;
  };
  members(ids: string[]): Member[];
  bus: HubBus;
  newId?: () => string;
  now?: () => number;
};

const COORDINATOR_ROLE = "coordinador";

/**
 * Lleva los debates en grupo: a cada persona le toca por turnos en su propia sesión (se ve en la app y
 * recuerda el debate); el hub junta lo que dijo, aplica las reglas (debate-rules) y le pasa el turno al
 * siguiente con lo dicho desde su último turno. Avisa de cada cambio con "debate.changed".
 */
export class DebateService {
  // ponytail: en memoria; si el hub se reinicia, los debates abiertos se pierden (sus sesiones siguen ahí).
  private readonly debates = new Map<string, Debate>();
  /** Sesión → debate y lo que lleva dicho en este turno. */
  private readonly listening = new Map<string, { debateId: string; texts: string[] }>();
  /** Por debate y persona: cuántos turnos había cuando habló por última vez. */
  private readonly seen = new Map<string, number>();
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(private readonly d: DebateDeps) {
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.now = d.now ?? Date.now;
  }

  start(): () => void {
    return this.d.bus.on(
      "session.event",
      ({ sessionId, event }) => {
        const l = this.listening.get(sessionId);
        if (!l) return;
        if (event.kind === "text") l.texts.push(event.text);
        if (event.kind === "turn_end") {
          this.listening.delete(sessionId);
          this.spoke(l.debateId, l.texts.join("\n"), event.outcome !== "success");
        }
      },
      { deferred: true },
    );
  }

  list(): Debate[] {
    return [...this.debates.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  open(input: { topic: string; personaIds: string[]; maxTurns: number; projectDir?: string }, actor: Actor): Debate {
    const ids = [...new Set(input.personaIds)];
    if (ids.length < 2) throw new DebateError("invalid", "A debate needs at least two personas.");
    if (this.d.members(ids).length !== ids.length) throw new DebateError("not_found", "Some of those personas don't exist.");
    const now = this.now();
    const debate: Debate = {
      id: this.newId(), topic: input.topic.trim(), personaIds: ids, maxTurns: Math.min(input.maxTurns, DEBATE_MAX_TURNS),
      sessionIds: {}, turns: [], round: 0, speaking: starterOf(ids, 0), status: "running", endedBy: null, createdAt: now, updatedAt: now,
    };
    this.debates.set(debate.id, debate);
    this.giveTurn(debate, actor, input.projectDir);
    return debate;
  }

  close(debateId: string): Debate {
    const d = this.require(debateId);
    if (d.status === "running") this.end(d, "user");
    return d;
  }

  private spoke(debateId: string, raw: string, failed: boolean): void {
    const d = this.debates.get(debateId);
    if (!d || d.status !== "running" || !d.speaking) return;
    const who = d.speaking;
    const isCoordinator = this.d.members([who])[0]?.role === COORDINATOR_ROLE;
    const turn = readTurn(raw, isCoordinator);
    d.turns.push({ personaId: who, round: d.round, text: turn.text, passed: turn.passed || failed, at: this.now() });
    this.seen.set(`${d.id}:${who}`, d.turns.length);
    const step = afterTurn(d, turn.close);
    if (step.kind === "end") return this.end(d, step.endedBy);
    d.round = step.round;
    d.speaking = step.speaking;
    this.giveTurn(d, { kind: "human" });
  }

  private giveTurn(d: Debate, actor: Actor, projectDir?: string): void {
    const who = d.speaking!;
    const members = this.d.members(d.personaIds);
    const me = members.find((m) => m.id === who)!;
    try {
      const sessionId = d.sessionIds[who];
      if (!sessionId) {
        const text = openingPrompt(d, me, members, me.role === COORDINATOR_ROLE);
        const s = this.d.sessions.start({ personaId: who, projectDir, title: `Debate: ${d.topic.slice(0, 60)}`, text }, actor);
        d.sessionIds[who] = s.id;
        this.listening.set(s.id, { debateId: d.id, texts: [] });
      } else {
        this.listening.set(sessionId, { debateId: d.id, texts: [] });
        const since = d.turns.slice(this.seen.get(`${d.id}:${who}`) ?? 0);
        this.d.sessions.send(sessionId, turnPrompt(d, since, members), "queue", actor);
      }
    } catch (err) {
      console.error(`[debate] no se pudo dar el turno a ${who}:`, err);
      return this.end(d, "error");
    }
    this.changed(d);
  }

  private end(d: Debate, endedBy: DebateEnd): void {
    d.status = "closed";
    d.endedBy = endedBy;
    d.speaking = null;
    for (const [sid, l] of this.listening) if (l.debateId === d.id) this.listening.delete(sid);
    this.changed(d);
  }

  private changed(d: Debate): void {
    d.updatedAt = this.now();
    this.d.bus.emit("debate.changed", structuredClone(d));
  }

  private require(id: string): Debate {
    const d = this.debates.get(id);
    if (!d) throw new DebateError("not_found", `Debate "${id}" not found.`);
    return d;
  }
}
