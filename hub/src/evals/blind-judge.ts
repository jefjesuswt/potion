import { DomainError } from "../shared/domain-error.ts";
import { jsonObjects } from "../shared/json-objects.ts";

/** Etiquetas neutras que ve el juez, en orden. Hasta 3 respuestas (la arena compara 2 o 3). */
export const NEUTRAL = ["A", "B", "C"] as const;

export type Score = { score: number; reason: string };

/** El juicio traducido de vuelta: `scores[i]` es el de `outputs[i]`; `winner` es un índice o "tie". */
export type Judged = {
  scores: Score[];
  winner: number | "tie";
  /** Qué etiqueta neutra vio el juez para cada índice (para auditar el ciego). */
  mapping: Record<string, number>;
  raw: string;
};

export type BlindJudgeInput = { rubric: string; task: string; outputs: string[]; random?: () => number };

/**
 * Juicio a ciegas (SPEC §10): el juez ve las respuestas con etiquetas neutras en orden aleatorio, nunca de
 * quién son; su nota se traduce de vuelta a cada respuesta. `ask` le hace la pregunta al juez y devuelve su texto.
 */
export async function blindJudge(ask: (prompt: string) => Promise<string>, input: BlindJudgeInput): Promise<Judged> {
  const n = input.outputs.length;
  if (n < 2 || n > NEUTRAL.length) throw new DomainError("invalid", `A blind judgement compares 2 to ${NEUTRAL.length} answers, not ${n}.`);
  const order = shuffle([...Array(n).keys()], input.random ?? Math.random);
  const labels = NEUTRAL.slice(0, n);
  const raw = await ask(judgePrompt(input.rubric, input.task, order.map((i) => input.outputs[i]!)));
  const verdict = parseJudgement(raw, labels);
  const mapping = Object.fromEntries(order.map((outputIndex, i) => [labels[i]!, outputIndex]));
  return {
    scores: input.outputs.map((_, i) => verdict[labels[order.indexOf(i)]!]!),
    winner: verdict.winner === "tie" ? "tie" : mapping[verdict.winner]!,
    mapping,
    raw,
  };
}

export function judgePrompt(rubric: string, task: string, blindOutputs: string[]): string {
  const labels = NEUTRAL.slice(0, blindOutputs.length);
  const shape = labels.map((l) => `"${l}":{"score":0-10,"reason":"..."}`).join(",");
  return [
    `Compara ${blindOutputs.length} respuestas a la misma tarea con esta rúbrica. Sé exigente: una rúbrica fácil infla las notas.`,
    `## Rúbrica\n${rubric}`,
    `## Tarea\n${task}`,
    ...blindOutputs.map((o, i) => `## Respuesta ${labels[i]}\n${o || "(sin respuesta)"}`),
    "## Formato",
    `Responde SOLO con un objeto JSON, sin texto alrededor: {${shape},"winner":${labels.map((l) => `"${l}"`).join("|")}|"tie"}`,
  ].join("\n\n");
}

type Verdict = Record<string, Score> & { winner: string };

/** Saca el último objeto JSON de la respuesta del juez con una nota 0–10 por etiqueta. Si no cumple, error claro. */
export function parseJudgement(text: string, labels: readonly string[] = NEUTRAL.slice(0, 2)): Verdict {
  for (const raw of jsonObjects(text).reverse()) {
    try {
      const j = JSON.parse(raw) as Verdict;
      const ok = (s: unknown) => typeof (s as { score?: unknown })?.score === "number" && (s as Score).score >= 0 && (s as Score).score <= 10;
      if (labels.every((l) => ok(j[l])) && [...labels, "tie"].includes(j.winner)) return j;
    } catch {
      // probar el siguiente
    }
  }
  throw new DomainError("invalid", `The judge didn't return the requested JSON: ${text.slice(0, 200)}`);
}

/** Fisher–Yates con el `random` inyectable (los tests fijan el orden). */
function shuffle<T>(xs: T[], random: () => number): T[] {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = i - Math.floor(random() * (i + 1)); // con 2: random < 0.5 deja el orden, como antes
    [xs[i], xs[j]] = [xs[j]!, xs[i]!];
  }
  return xs;
}
