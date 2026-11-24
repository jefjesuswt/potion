import type { HubBus } from "../hub-events.ts";
import type { Actor, SessionSummary } from "../protocol/index.ts";
import { DEBATE_HUMAN_ID, DEBATE_MAX_TURNS, type Debate, type DebateEnd } from "../protocol/debate.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { DebateRepository } from "../store/debate-repository.ts";
import { openingPrompt, turnPrompt, type Member } from "./debate-prompts.ts";
import { afterTurn, countPersonaTurns, readTurn, reopenRound, starterOf } from "./debate-rules.ts";

export class DebateError extends DomainError {}

/** Lo que el debate necesita de las sesiones y las personas. */
export type DebateDeps = {
  sessions: {
    start(input: { personaId: string; projectDir?: string; title: string; text: string }, actor: Actor): SessionSummary;
    send(sessionId: string, text: string, mode: "steer" | "queue", actor: Actor): void;
  };
  members(ids: string[]): Member[];
  bus: HubBus;
  /** Si se pasa, los debates sobreviven reinicios del hub en SQLite. */
  store?: DebateRepository;
  newId?: () => string;
  now?: () => number;
};

const COORDINATOR_ROLE = "coordinador";

/**
 * Lleva los debates en grupo: a cada persona le toca por turnos en su propia sesión (se ve en la app y
 * recuerda el debate); el hub junta lo que dijo, aplica las reglas (debate-rules) y le pasa el turno al
 * siguiente con lo dicho desde su último turno. Permite intervenir (steer) en marcha o reabrir un debate
 * cerrado, y persiste todo en SQLite si recibe `store`.
 */
export class DebateService {
  private readonly debates = new Map<string, Debate>();
  /** Sesión → debate y lo que lleva dicho en este turno. */
  private readonly listening = new Map<string, { debateId: string; texts: string[] }>();
  /** Por debate: cuántos turnos había cuando se entregó el último turno a cada persona. */
  private readonly seen = new Map<string, Record<string, number>>();
  /** Carpeta de proyecto opcional por debate (para sesiones que aún no se han abierto). */
  private readonly projectDirs = new Map<string, string | undefined>();
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(private readonly d: DebateDeps) {
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.now = d.now ?? Date.now;
    this.restore();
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
    this.seen.set(debate.id, {});
    this.projectDirs.set(debate.id, input.projectDir);
    this.giveTurn(debate, actor);
    return structuredClone(debate);
  }

  close(debateId: string): Debate {
    const d = this.require(debateId);
    if (d.status === "running") this.end(d, "user");
    return structuredClone(d);
  }

  /**
   * Intervención humana (steer):
   * - Si el debate está en marcha, se anota ya y todos los participantes la reciben en su siguiente turno
   *   (incluido quien estaba hablando ahora, en cuanto le vuelva a tocar).
   * - Si estaba cerrado, lo reabre en una ronda nueva (ampliando turnos si se habían agotado) y pasa el turno.
   */
  steer(debateId: string, text: string, actor: Actor, extraTurns?: number): Debate {
    const clean = text.trim();
    if (!clean) throw new DebateError("invalid", "Message cannot be empty.");
    const d = this.require(debateId);
    if (d.status === "running") {
      d.turns.push({ personaId: DEBATE_HUMAN_ID, round: d.round, text: clean, passed: false, at: this.now() });
      this.changed(d);
      return structuredClone(d);
    }
    const nextRound = reopenRound(d);
    d.round = nextRound;
    d.turns.push({ personaId: DEBATE_HUMAN_ID, round: nextRound, text: clean, passed: false, at: this.now() });
    const used = countPersonaTurns(d.turns);
    if (extraTurns !== undefined || used >= d.maxTurns) {
      d.maxTurns = Math.max(d.maxTurns, used) + (extraTurns ?? Math.max(6, d.personaIds.length * 2));
    }
    d.status = "running";
    d.endedBy = null;
    d.speaking = starterOf(d.personaIds, nextRound);
    this.giveTurn(d, actor);
    return structuredClone(d);
  }

  private spoke(debateId: string, raw: string, failed: boolean): void {
    const d = this.debates.get(debateId);
    if (!d || d.status !== "running" || !d.speaking) return;
    const who = d.speaking;
    const isCoordinator = this.d.members([who])[0]?.role === COORDINATOR_ROLE;
    const turn = readTurn(raw, isCoordinator);
    d.turns.push({ personaId: who, round: d.round, text: turn.text, passed: turn.passed || failed, at: this.now() });
    const step = afterTurn(d, turn.close);
    if (step.kind === "end") return this.end(d, step.endedBy);
    d.round = step.round;
    d.speaking = step.speaking;
    this.giveTurn(d, { kind: "human" });
  }

  private giveTurn(d: Debate, actor: Actor): void {
    const who = d.speaking!;
    const members = this.d.members(d.personaIds);
    const me = members.find((m) => m.id === who);
    if (!me) return this.end(d, "error");
    const seenMap = this.seen.get(d.id) ?? {};
    const deliveredUpTo = d.turns.length;
    try {
      const sessionId = d.sessionIds[who];
      if (!sessionId) {
        const text = openingPrompt(d, me, members, me.role === COORDINATOR_ROLE);
        const s = this.d.sessions.start(
          { personaId: who, projectDir: this.projectDirs.get(d.id), title: `Debate: ${d.topic.slice(0, 60)}`, text },
          actor,
        );
        d.sessionIds[who] = s.id;
        this.listening.set(s.id, { debateId: d.id, texts: [] });
      } else {
        this.listening.set(sessionId, { debateId: d.id, texts: [] });
        // Se filtra lo dicho por uno mismo y se corta en `seen[who]` (lo ya entregado antes): así, si el usuario
        // intervino mientras `who` hablaba, `who` lo recibirá en su siguiente turno.
        const since = d.turns.slice(seenMap[who] ?? 0).filter((t) => t.personaId !== who);
        this.d.sessions.send(sessionId, turnPrompt(d, since, members), "queue", actor);
      }
      seenMap[who] = deliveredUpTo;
      this.seen.set(d.id, seenMap);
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
    this.d.store?.save({ debate: d, seen: this.seen.get(d.id) ?? {}, projectDir: this.projectDirs.get(d.id) });
    this.d.bus.emit("debate.changed", structuredClone(d));
  }

  /** Al arrancar el hub no hay procesos vivos: los debates que quedaron en marcha se marcan interrumpidos y se pueden reabrir con steer. */
  private restore(): void {
    if (!this.d.store) return;
    for (const entry of this.d.store.list()) {
      const { debate, seen, projectDir } = entry;
      this.seen.set(debate.id, { ...seen });
      this.projectDirs.set(debate.id, projectDir);
      if (debate.status === "running") {
        debate.status = "closed";
        debate.endedBy = "interrupted";
        debate.speaking = null;
        debate.updatedAt = this.now();
        this.d.store.save({ debate, seen, projectDir });
      }
      this.debates.set(debate.id, debate);
    }
  }

  private require(id: string): Debate {
    const d = this.debates.get(id);
    if (!d) throw new DebateError("not_found", `Debate "${id}" not found.`);
    return d;
  }
}
