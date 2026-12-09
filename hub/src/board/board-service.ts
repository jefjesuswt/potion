import { environmentOf } from "../workspace/environment.ts";
import { existsSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Actor, Arena, Card, CardStatus, Evidence, GateRun, Verdict } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { CardRepository } from "../store/card-repository.ts";
import { canMove, gateWaived, hasIndependentPass, statusAfterVerdict, type RuleResult } from "./card-rules.ts";
import { DomainError } from "../shared/domain-error.ts";

export class BoardError extends DomainError {}

/** Pasadas de gates que guarda cada tarjeta. */
export const GATE_HISTORY = 10;

/** Autor de los comentarios que deja el propio hub (como en GateService). */
const HUB: Actor = { kind: "human" };

/** Lo único que el tablero necesita saber de las sesiones. */
export type SessionLookup = { exists(sessionId: string): boolean };
export type PersonaLookup = { exists(personaId: string): boolean };

export type BoardServiceDeps = {
  cards: CardRepository;
  sessions: SessionLookup;
  personas: PersonaLookup;
  /** Carpetas donde puede vivir la evidencia además del projectDir de la tarjeta (p. ej. ~/.potion). */
  evidenceRoots: string[];
  bus: HubBus;
  /** Gates del harness para "→ review" (0024). Sin esto, no se exigen. */
  gates?: { check(card: Card, actor?: Actor, to?: CardStatus): RuleResult };
  /** Huella del trabajo de la tarjeta (la de los gates, 0024): se guarda con cada veredicto. */
  fingerprint?: (card: Card) => string | undefined;
  newId?: () => string;
  now?: () => number;
};

/**
 * Casos de uso del kanban. Las reglas de movimiento viven en card-rules.ts; aquí solo se
 * aplican, se persiste y se avisa con "board.changed".
 */
export class BoardService {
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(private readonly d: BoardServiceDeps) {
    this.newId = d.newId ?? (() => crypto.randomUUID());
    this.now = d.now ?? Date.now;
  }

  get(cardId: string): Card {
    return this.require(cardId);
  }

  list(projectDir?: string): Card[] {
    return this.d.cards.list(projectDir).filter((c) => c.archivedAt == null);
  }

  /** Solo las archivadas (vista «Archived»): el tablero no las lista. */
  archived(projectDir?: string): Card[] {
    return this.d.cards.list(projectDir).filter((c) => c.archivedAt != null);
  }

  /** Archiva una tarjeta en done, blocked o backlog (a mano): sale del tablero. */
  archive(cardId: string, reason?: string): Card {
    const card = this.require(cardId);
    if (card.archivedAt != null) return card;
    if (card.status !== "done" && card.status !== "blocked" && card.status !== "backlog") {
      throw new BoardError("not_done", `Only done, blocked or backlog cards can be archived (card is ${card.status}).`);
    }
    return this.commit({ ...card, archivedAt: this.now(), archivedFrom: card.status, ...(reason ? { archiveReason: reason } : {}) });
  }

  /** Desarchiva: vuelve a su estado anterior (done si se archivó antes de guardar el origen). */
  unarchive(cardId: string): Card {
    const card = this.require(cardId);
    if (card.archivedAt == null) return card;
    const next = { ...card };
    delete next.archivedAt;
    delete next.archivedFrom;
    delete next.archiveReason;
    return this.commit(withStatus(next, card.archivedFrom ?? "done"));
  }

  /**
   * Barrido automático: archiva las tarjetas en done sin archivar cuya `updatedAt` tenga más de
   * `afterDays` días. Solo done: review/verified/in_progress nunca se archivan solas.
   * Devuelve las archivadas.
   */
  sweepArchivable(afterDays: number, now = this.now()): Card[] {
    const cutoff = now - afterDays * 86_400_000;
    return this.d.cards
      .list()
      .filter((c) => c.archivedAt == null && c.status === "done" && c.updatedAt <= cutoff)
      .map((c) => this.commit({ ...c, archivedAt: now }));
  }

  create(input: { projectDir: string; title: string; body: string; feature?: string }): Card {
    const now = this.now();
    return this.commit({
      id: this.newId(),
      projectDir: input.projectDir,
      environment: environmentOf(input.projectDir) ?? undefined,
      title: requireTitle(input.title),
      body: input.body,
      feature: input.feature,
      status: "backlog",
      assignees: [],
      evidence: [],
      verdicts: [],
      comments: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  update(cardId: string, patch: { title?: string; body?: string; feature?: string }): Card {
    const card = this.require(cardId);
    const title = patch.title === undefined ? undefined : requireTitle(patch.title);
    return this.commit({ ...card, ...definedOnly({ ...patch, title }) });
  }

  move(cardId: string, to: CardStatus, actor: Actor, reason?: string): Card {
    const card = this.require(cardId);
    if (card.archivedAt != null) throw new BoardError("archived", "The card is archived. Unarchive it first.");
    const gates = this.d.gates;
    const rule = canMove(card, to, actor, reason, gates && (() => gates.check(card, actor, to)));
    if (!rule.ok) throw new BoardError(rule.code, rule.reason);
    // review → done directo: el clic del humano es la verificación; queda como PASS suyo.
    if (to === "done" && card.status === "review" && actor.kind === "human") {
      const last = card.verdicts.at(-1);
      const confirmed = {
        id: this.newId(),
        verdict: "PASS" as const,
        reason: "Confirmed done",
        evidenceIds: last?.evidenceIds ?? [],
        by: actor,
        createdAt: this.now(),
      };
      return this.commit(withStatus({ ...card, verdicts: [...card.verdicts, confirmed] }, to, reason));
    }
    return this.commit(withStatus(card, to, reason));
  }

  /** Guarda la pasada de gates en curso o terminada; la app la pinta en vivo con "board.changed". */
  /** Guarda la pasada de gates. Al acabar, cuenta los fallos seguidos (0 si pasó) y la añade al historial. */
  setGateRun(cardId: string, gateRun: GateRun): Card {
    const card = this.require(cardId);
    if (gateRun.status === "running") return this.commit({ ...card, gateRun });
    const gateFailures = gateRun.status === "passed" ? 0 : (card.gateFailures ?? 0) + 1;
    const gateHistory = [...(card.gateHistory ?? []), gateRun].slice(-GATE_HISTORY);
    return this.commit({ ...card, gateRun, gateFailures, gateHistory });
  }

  /** Guarda el estado de la arena de la tarjeta (0031); lo lleva ArenaService. */
  setArena(cardId: string, arena: Arena): Card {
    return this.commit({ ...this.require(cardId), arena });
  }

  assign(cardId: string, input: { ownerSessionId?: string; assignees?: string[] }): Card {
    const card = this.require(cardId);
    if (input.ownerSessionId && !this.d.sessions.exists(input.ownerSessionId)) {
      throw new BoardError("not_found", `Session "${input.ownerSessionId}" not found.`);
    }
    const unknown = (input.assignees ?? []).filter((id) => !this.d.personas.exists(id));
    if (unknown.length) throw new BoardError("not_found", `Unknown persona: ${unknown.join(", ")}.`);
    return this.commit({ ...card, ...definedOnly(input) });
  }

  comment(cardId: string, text: string, by: Actor): Card {
    const card = this.require(cardId);
    return this.commit({ ...card, comments: [...card.comments, { id: this.newId(), text, by, createdAt: this.now() }] });
  }

  attachEvidence(cardId: string, input: { path: string; kind: Evidence["kind"] }, by: Actor): Card {
    const card = this.require(cardId);
    const path = resolve(card.projectDir, input.path); // normaliza ".." y respeta las rutas absolutas
    this.checkEvidencePath(card, path);
    const evidence: Evidence = { id: this.newId(), path, kind: input.kind, addedBy: by, addedAt: this.now() };
    return this.commit({ ...card, evidence: [...card.evidence, evidence] });
  }

  /** Quita evidencias concretas de la tarjeta (p. ej. al rotar pasadas verdes antiguas). */
  removeEvidence(cardId: string, evidenceIds: string[]): Card {
    if (evidenceIds.length === 0) return this.require(cardId);
    const card = this.require(cardId);
    const drop = new Set(evidenceIds);
    const evidence = card.evidence.filter((e) => !drop.has(e.id));
    return evidence.length === card.evidence.length ? card : this.commit({ ...card, evidence });
  }

  /**
   * Ruta real del archivo de una evidencia, para servirlo. Se vuelve a comprobar: el archivo
   * pudo cambiar (o volverse un enlace a otra parte) después de adjuntarlo.
   */
  evidenceFile(cardId: string, evidenceId: string): string {
    const card = this.require(cardId);
    const ev = card.evidence.find((e) => e.id === evidenceId);
    if (!ev) throw new BoardError("not_found", `Evidence "${evidenceId}" not found on card "${cardId}".`);
    return this.checkEvidencePath(card, ev.path);
  }

  /** La evidencia vive en el proyecto de la tarjeta o en la carpeta de Potion, también tras seguir enlaces. */
  private checkEvidencePath(card: Card, path: string): string {
    const roots = [card.projectDir, ...this.d.evidenceRoots];
    const outside = () => new BoardError("invalid_path", `Evidence must be inside the card's project or the Potion folder: ${path}`);
    if (!roots.some((root) => isInside(root, path))) throw outside();
    if (!existsSync(path)) throw new BoardError("not_found", `Evidence file not found: ${path}`);
    // Un enlace simbólico dentro del proyecto no puede sacar el archivo de las carpetas permitidas.
    const real = realpathSync(path);
    if (!roots.some((root) => isInside(realOrSelf(root), real))) throw outside();
    return real;
  }

  /** Registra un veredicto y, si toca, mueve la tarjeta (FAIL → en curso, BLOCKED → bloqueada, PASS → verificada). */
  submitVerdict(cardId: string, input: { verdict: Verdict["verdict"]; reason: string; evidenceIds: string[] }, by: Actor): Card {
    const card = this.require(cardId);
    const known = new Set(card.evidence.map((e) => e.id));
    const unknown = input.evidenceIds.filter((id) => !known.has(id));
    if (unknown.length) throw new BoardError("not_found", `Unknown evidence on the card: ${unknown.join(", ")}.`);
    const verdict: Verdict = { id: this.newId(), ...input, ownerSessionId: card.ownerSessionId, fingerprint: this.d.fingerprint?.(card), by, createdAt: this.now() };
    const withVerdict = { ...card, verdicts: [...card.verdicts, verdict] };
    let next = statusAfterVerdict(withVerdict);
    const gates = this.d.gates;
    // Un PASS de sesión sobre código que cambió después de los gates no verifica nada: se queda en review.
    // Un PASS humano no exige la huella al día (0321b293): basta con que los gates pasaran alguna vez.
    // Sin harness, solo el PASS de una persona verifica (gateWaived).
    let held: string | undefined;
    if (next === "verified" && gates) {
      const g = gates.check(withVerdict, by, "verified");
      if (!g.ok && !gateWaived(g, "verified", by)) [next, held] = [null, g.reason];
    }
    if (input.verdict === "PASS" && card.status === "review" && !next && !held) {
      const pass = hasIndependentPass(withVerdict);
      if (!pass.ok) held = pass.reason;
    }
    // Que un PASS no mueva la tarjeta no puede pasar en silencio: el motivo queda como comentario.
    const comments = held ? [...card.comments, { id: this.newId(), text: `PASS recorded, but the card stays in review: ${held}`, by: HUB, createdAt: this.now() }] : card.comments;
    const recorded = { ...withVerdict, comments };
    const saved = this.commit(next ? withStatus(recorded, next, input.verdict === "BLOCKED" ? input.reason : undefined) : recorded);
    this.d.bus.emit("verdict.submitted", { card: saved, verdict });
    return saved;
  }

  private require(cardId: string): Card {
    const card = this.d.cards.get(cardId);
    if (!card) throw new BoardError("not_found", `No card "${cardId}".`);
    return card;
  }

  private commit(card: Card): Card {
    const prevStatus = this.d.cards.get(card.id)?.status ?? null;
    const saved = { ...card, updatedAt: this.now() };
    this.d.cards.save(saved);
    this.d.bus.emit("board.changed", saved);
    // El anterior lo conoce el servicio, no quien escucha: así un reinicio no pierde transiciones.
    if (prevStatus !== null && prevStatus !== saved.status) {
      this.d.bus.emit("card.status_changed", { card: saved, prevStatus });
    }
    return saved;
  }
}

function withStatus(card: Card, status: CardStatus, reason?: string): Card {
  return { ...card, status, blockedReason: status === "blocked" ? reason?.trim() : undefined };
}

function definedOnly<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function requireTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) throw new BoardError("invalid", "The title can't be empty.");
  return trimmed;
}

/** `path` ya viene resuelto (absoluto y sin "..") por attachEvidence. */
function isInside(root: string, path: string): boolean {
  const rel = relative(resolve(root), path);
  return !isAbsolute(rel) && rel.split(sep)[0] !== "..";
}

function realOrSelf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}
