import type { HubBus } from "../hub-events.ts";
import type { Actor, Debate, DebateEnd, DebateGoal, DebateOutcomeDraft, SessionSummary } from "../protocol/index.ts";
import { DEBATE_HUMAN_ID, DEBATE_MAX_TURNS } from "../protocol/debate.ts";
import type { DebateRepository } from "../store/debate-repository.ts";
import { COORDINATOR_ROLE, DebateError, parseDebateGoal, resolveModerator, validateModerator } from "./debate-goal.ts";
import type { CardCreator } from "./debate-outcome-apply.ts";
import { DebateOutcomeCoordinator } from "./debate-outcome.ts";
import { openingPrompt, turnPrompt, type Member } from "./debate-prompts.ts";
import { afterTurn, countPersonaTurns, readTurn, reopenRound, starterOf } from "./debate-rules.ts";

export { DebateError } from "./debate-goal.ts";

/** Lo que el debate necesita de las sesiones, las personas y el tablero. */
export type DebateDeps = {
  sessions: {
    start(input: { personaId: string; projectDir?: string; title: string; text: string; startedBy: "debate" }, actor: Actor): SessionSummary;
    /** Un aviso de Potion a una sesión del debate (su turno, el borrador): se encola. */
    notify(sessionId: string, text: string): void;
  };
  members(ids: string[]): Member[];
  bus: HubBus;
  /** Si se pasa, los debates sobreviven reinicios del hub en SQLite. */
  store?: DebateRepository;
  /** Para aplicar resultados de tipo `cards` en el Backlog (mismo servicio que `card.create`). */
  cards?: CardCreator;
  newId?: () => string;
  now?: () => number;
};

/**
 * Orquesta los debates en grupo: turnos por rondas (debate-rules), objetivo (debate-goal),
 * redacción y ciclo de vida del resultado (debate-outcome) y persistencia en SQLite.
 */
export class DebateService {
  private readonly debates = new Map<string, Debate>();
  /** Sesión → debate y lo que lleva dicho en este turno. */
  private readonly listening = new Map<string, { debateId: string; texts: string[] }>();
  /** Por debate: cuántos turnos había cuando se entregó el último turno a cada persona. */
  private readonly seen = new Map<string, Record<string, number>>();
  /** Carpeta de proyecto opcional por debate (para sesiones y para aplicar el resultado). */
  private readonly projectDirs = new Map<string, string | undefined>();
  private readonly outcomes: DebateOutcomeCoordinator;
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(private readonly d: DebateDeps) {
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.now = d.now ?? Date.now;
    this.outcomes = new DebateOutcomeCoordinator({
      sessions: d.sessions,
      debate: (id) => this.debates.get(id),
      projectDir: (id) => this.projectDirs.get(id),
      changed: (debate) => this.changed(debate),
      cards: d.cards,
      now: this.now,
    });
    this.restore();
  }

  start(): () => void {
    return this.d.bus.on(
      "session.event",
      ({ sessionId, event }) => {
        if (this.outcomes.onSessionEvent(sessionId, event)) return;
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

  open(
    input: { topic: string; personaIds: string[]; maxTurns: number; projectDir?: string; goal: DebateGoal; moderatorId?: string },
    actor: Actor,
  ): Debate {
    const ids = [...new Set(input.personaIds)];
    if (ids.length < 2) throw new DebateError("invalid", "A debate needs at least two personas.");
    const members = this.d.members(ids);
    if (members.length !== ids.length) throw new DebateError("not_found", "Some of those personas don't exist.");
    const goal = parseDebateGoal(input.goal, input.projectDir);
    validateModerator(ids, input.moderatorId);
    const now = this.now();
    const debate: Debate = {
      id: this.newId(),
      topic: input.topic.trim(),
      goal,
      personaIds: ids,
      moderatorId: resolveModerator(members, input.moderatorId),
      maxTurns: Math.min(input.maxTurns, DEBATE_MAX_TURNS),
      sessionIds: {},
      turns: [],
      round: 0,
      speaking: starterOf(ids, 0),
      status: "running",
      endedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    this.debates.set(debate.id, debate);
    this.seen.set(debate.id, {});
    this.projectDirs.set(debate.id, input.projectDir);
    this.giveTurn(debate, actor);
    return structuredClone(debate);
  }

  close(debateId: string, withOutcome = true, actor: Actor = { kind: "human" }): Debate {
    const d = this.require(debateId);
    if (d.status === "running") this.end(d, "user", withOutcome, actor);
    return structuredClone(d);
  }

  /** Intervención humana (steer): en marcha la anota; cerrado lo reabre en ronda nueva. */
  steer(debateId: string, text: string, actor: Actor, extraTurns?: number): Debate {
    const clean = text.trim();
    if (!clean) throw new DebateError("invalid", "Message cannot be empty.");
    const d = this.require(debateId);
    if (d.status === "running") {
      d.turns.push({ personaId: DEBATE_HUMAN_ID, round: d.round, text: clean, passed: false, at: this.now() });
      this.changed(d);
      return structuredClone(d);
    }
    this.outcomes.cancel(d.id);
    if (d.outcome && d.outcome.status !== "approved") d.outcome = undefined;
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

  updateOutcome(debateId: string, draft: DebateOutcomeDraft): Debate {
    const d = this.require(debateId);
    this.outcomes.update(d, draft);
    return structuredClone(d);
  }

  resolveOutcome(debateId: string, decision: "approve" | "discard"): Debate {
    const d = this.require(debateId);
    this.outcomes.resolve(d, decision);
    return structuredClone(d);
  }

  redraftOutcome(debateId: string, actor: Actor = { kind: "human" }): Debate {
    const d = this.require(debateId);
    this.outcomes.redraft(d, this.d.members(d.personaIds), this.seenOf(d.id), actor);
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
    if (step.kind === "end") return this.end(d, step.endedBy, true);
    d.round = step.round;
    d.speaking = step.speaking;
    this.giveTurn(d, { kind: "human" });
  }

  private giveTurn(d: Debate, actor: Actor): void {
    const who = d.speaking!;
    const members = this.d.members(d.personaIds);
    const me = members.find((m) => m.id === who);
    if (!me) return this.end(d, "error", false);
    const seenMap = this.seenOf(d.id);
    const deliveredUpTo = d.turns.length;
    try {
      const sessionId = d.sessionIds[who];
      if (!sessionId) {
        const text = openingPrompt(d, me, members, me.role === COORDINATOR_ROLE);
        const s = this.d.sessions.start(
          { personaId: who, projectDir: this.projectDirs.get(d.id), title: `Debate: ${d.topic.slice(0, 60)}`, text, startedBy: "debate" },
          actor,
        );
        d.sessionIds[who] = s.id;
        this.listening.set(s.id, { debateId: d.id, texts: [] });
      } else {
        this.listening.set(sessionId, { debateId: d.id, texts: [] });
        const since = d.turns.slice(seenMap[who] ?? 0).filter((t) => t.personaId !== who);
        this.d.sessions.notify(sessionId, turnPrompt(d, since, members));
      }
      seenMap[who] = deliveredUpTo;
    } catch (err) {
      console.error(`[debate] no se pudo dar el turno a ${who}:`, err);
      return this.end(d, "error", false);
    }
    this.changed(d);
  }

  private end(d: Debate, endedBy: DebateEnd, withOutcome: boolean, actor: Actor = { kind: "human" }): void {
    d.status = "closed";
    d.endedBy = endedBy;
    d.speaking = null;
    for (const [sid, l] of this.listening) if (l.debateId === d.id) this.listening.delete(sid);
    this.changed(d);
    if (withOutcome && d.goal.kind !== "free" && endedBy !== "error" && endedBy !== "interrupted") {
      this.outcomes.begin(d, this.d.members(d.personaIds), this.seenOf(d.id), actor);
    }
  }

  private changed(d: Debate): void {
    d.updatedAt = this.now();
    this.d.store?.save({ debate: d, seen: this.seenOf(d.id), projectDir: this.projectDirs.get(d.id) });
    this.d.bus.emit("debate.changed", structuredClone(d));
  }

  private restore(): void {
    if (!this.d.store) return;
    for (const { debate, seen, projectDir } of this.d.store.list()) {
      this.seen.set(debate.id, { ...seen });
      this.projectDirs.set(debate.id, projectDir);
      let dirty = false;
      if (debate.status === "running") {
        debate.status = "closed";
        debate.endedBy = "interrupted";
        debate.speaking = null;
        dirty = true;
      }
      if (this.outcomes.recoverOnRestart(debate)) dirty = true;
      if (dirty) {
        debate.updatedAt = this.now();
        this.d.store.save({ debate, seen, projectDir });
      }
      this.debates.set(debate.id, debate);
    }
  }

  private seenOf(id: string): Record<string, number> {
    let s = this.seen.get(id);
    if (!s) {
      s = {};
      this.seen.set(id, s);
    }
    return s;
  }

  private require(id: string): Debate {
    const d = this.debates.get(id);
    if (!d) throw new DebateError("not_found", `Debate "${id}" not found.`);
    return d;
  }
}
