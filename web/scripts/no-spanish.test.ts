// Anti-Spanish invariant (card 649400af): every visible string in web/src
// must be English. Fails if any .ts/.tsx file (including tests) contains
// Spanish-specific letters (a-acute etc., n-tilde, inverted marks) outside
// comments. Comments may stay in Spanish; protocol and CSS values with no
// such letters pass untouched.
//
// The pattern below spells the letters literally on purpose (this file
// lives in scripts/, and the check only covers ../src).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

const SRC = join(import.meta.dir, "..", "src");
const SPANISH = /[áéíóúñ¿¡ÁÉÍÓÚÑ]/;
const STRIP = (s: string): string => {
  let out = "";
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i]!;
    if (c === "/" && s[i + 1] === "/") {
      while (i < n && s[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && s[i + 1] === "*") {
      i += 2;
      while (i < n && !(s[i] === "*" && s[i + 1] === "/")) {
        if (s[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
      continue;
    }
    out += c;
    if (c === '"' || c === "'") {
      const q = c;
      i++;
      while (i < n) {
        out += s[i]!;
        if (s[i] === "\\") {
          out += s[i + 1] ?? "";
          i += 2;
          continue;
        }
        if (s[i] === q) break;
        i++;
      }
    } else if (c === "`") {
      i++;
      let depth = 0;
      while (i < n) {
        const d = s[i]!;
        out += d;
        if (d === "\\") {
          out += s[i + 1] ?? "";
          i += 2;
          continue;
        }
        if (d === "$" && s[i + 1] === "{") {
          out += "{";
          i += 2;
          depth++;
          continue;
        }
        if (d === "}" && depth > 0) {
          depth--;
          i++;
          continue;
        }
        if (d === "`" && depth === 0) break;
        i++;
      }
    }
    i++;
  }
  return out;
};

function walk(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.tsx?$/.test(e)) acc.push(p);
  }
  return acc;
}

describe("no-spanish", () => {
  test("no Spanish-specific letters outside comments in web/src", () => {
    const bad: string[] = [];
    for (const f of walk(SRC)) {
      const lines = STRIP(readFileSync(f, "utf8")).split("\n");
      lines.forEach((ln, ix) => {
        if (SPANISH.test(ln)) bad.push(`${f.replace(SRC + "/", "")}:${ix + 1}: ${ln.trim().slice(0, 120)}`);
      });
    }
    expect(bad).toEqual([]);
  }, 30_000);
});
