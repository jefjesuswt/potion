// Genera src/kit/mascot/anchors.gen.ts: dónde se apoya el sombrero en cada forma.
// Mismo algoritmo que Compose (OutfitAnchors.hat en …/mascot/OutfitPainter.kt):
// recorre el cuerpo fila a fila desde arriba y se queda con la primera fila lo
// bastante ancha (o la más ancha antes de los ojos). Necesita un navegador para
// medir el relleno real del trazo: `bun scripts/gen-mascot-anchors.ts`.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import "../../design/mascots/potion-mascots.js";

const SPEC = (globalThis as unknown as { PotionMascots: { SPEC: { shapes: Record<string, { d: string; sat?: string; eyes: { y: number } }> } } }).PotionMascots.SPEC;

const browser = await chromium.launch();
const page = await browser.newPage();
const anchors = await page.evaluate((shapes) => {
  const FIT = 34, SCAN = 16, MIN = 32, MAX = 56, CLEAR = 17, WIDTH = 40;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  document.body.appendChild(svg);
  const out: Record<string, { x: number; y: number; s: number }> = {};
  for (const [id, sh] of Object.entries(shapes)) {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", sh.d);
    svg.appendChild(p);
    const top = p.getBBox().y;
    const row = (y: number): [number, number] | null => {
      let a: number | null = null, b: number | null = null;
      for (let x = -10; x <= 110; x += 0.25) {
        const pt = svg.createSVGPoint();
        pt.x = x; pt.y = y;
        if (p.isPointInFill(pt)) { if (a === null) a = x; b = x; }
      }
      return a === null || b === null ? null : [a, b];
    };
    const limit = Math.min(top + SCAN, sh.eyes.y - CLEAR);
    let best: [number, [number, number]] | null = null;
    for (let y = top + 0.5; y <= limit; y += 0.5) {
      const r = row(y);
      if (r) {
        if (!best || r[1] - r[0] > best[1][1] - best[1][0]) best = [y, r];
        if (r[1] - r[0] >= FIT) break;
      }
    }
    const [by, span] = best ?? [top, [45, 55] as [number, number]];
    const w = Math.min(MAX, Math.max(MIN, (span[1] - span[0]) * 1.3));
    out[id] = { x: +((span[0] + span[1]) / 2).toFixed(2), y: +(by + 1).toFixed(2), s: +(w / WIDTH).toFixed(3) };
    p.remove();
  }
  return out;
}, SPEC.shapes);
await browser.close();

const target = resolve(import.meta.dir, "../src/kit/mascot/anchors.gen.ts");
writeFileSync(
  target,
  `// Generado por scripts/gen-mascot-anchors.ts: no editar a mano.\n` +
    `// Centro del ala del sombrero (viewBox 0..100) y escala del dibujo, por forma.\n` +
    `export const HAT_ANCHORS: Record<string, { x: number; y: number; s: number }> = ${JSON.stringify(anchors, null, 2)};\n`,
);
console.log(`ok: ${Object.keys(anchors).length} formas → ${target}`);
