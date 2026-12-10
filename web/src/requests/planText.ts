// Texto del documento del plan (plan-review.md): partir el markdown en bloques
// de primer nivel (el índice de bloque es contrato con el hub: igual que
// `splitPlanBlocks` en Kotlin y `blocks.rs` en GPUI) y diff por líneas (LCS,
// igual que `planDiff` en Kotlin y `diff.rs` en GPUI).

/** Un bloque es una tanda de líneas no vacías; el código cercado va entero, cada encabezado es un bloque y cada paso de una lista de primer nivel (con sus subpuntos) también. */
export function splitPlanBlocks(markdown: string): string[] {
  const blocks: string[] = [];
  let current: string[] = [];
  let fence: string | null = null;
  const flush = (): void => {
    if (current.length > 0) blocks.push(current.join("\n"));
    current = [];
  };
  for (const line of markdown.split("\n")) {
    const trimmed = line.trimStart();
    if (fence !== null) {
      current.push(line);
      if (trimmed.startsWith(fence)) {
        fence = null;
        flush();
      }
      continue;
    }
    const marker = ["```", "~~~"].find((m) => trimmed.startsWith(m));
    if (marker !== undefined) {
      flush();
      fence = marker;
      current.push(line);
    } else if (line.trim() === "") {
      flush();
    } else if (trimmed.startsWith("#")) {
      flush();
      blocks.push(line);
    } else if (isTopLevelItem(line)) {
      flush();
      current.push(line);
    } else {
      current.push(line);
    }
  }
  flush();
  return blocks;
}

const ORDERED_ITEM = /^\d+[.)] /;

function isTopLevelItem(line: string): boolean {
  return (line.length > 1 && "-*+".includes(line[0]!) && line[1] === " ") || ORDERED_ITEM.test(line);
}

/** Si el plan empieza con un encabezado (entonces la cabecera no repite el título). */
export function startsWithHeading(markdown: string): boolean {
  const first = markdown.split("\n").find((l) => l.trim() !== "");
  return first?.trimStart().startsWith("#") ?? false;
}

export type PlanDiffKind = "same" | "added" | "removed";

export interface PlanDiffLine {
  kind: PlanDiffKind;
  text: string;
}

/** Diff por líneas entre dos versiones (subsecuencia común más larga). */
export function planDiff(oldText: string, newText: string): PlanDiffLine[] {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: PlanDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ kind: "removed", text: a[i]! });
      i++;
    } else {
      out.push({ kind: "added", text: b[j]! });
      j++;
    }
  }
  while (i < a.length) out.push({ kind: "removed", text: a[i++]! });
  while (j < b.length) out.push({ kind: "added", text: b[j++]! });
  return out;
}

/** «1 line», «3 lines» (#53). */
export function lineCount(n: number): string {
  return n === 1 ? "1 line" : `${n} lines`;
}
