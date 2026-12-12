// Markdown mínimo del texto del agente (como MarkdownText de Compose): bloques
// cercados con su cabecera, títulos, listas y párrafos; en línea, negrita,
// cursiva, código y enlaces. Lógica pura, sin React, para `bun test`.

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold"; children: Inline[] }
  | { kind: "em"; children: Inline[] }
  | { kind: "code"; text: string }
  | { kind: "link"; href: string; children: Inline[] };

export type Block =
  | { kind: "para"; inline: Inline[] }
  | { kind: "heading"; level: number; inline: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "quote"; inline: Inline[] };

const FENCE = /^\s*```\s*([\w+-]*)\s*$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const ORDERED = /^\s*\d+[.)]\s+(.*)$/;

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "para", inline: parseInline(para.join("\n")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      i++;
      // Sin cierre (texto en streaming): el bloque llega hasta el final.
      while (i < lines.length && !FENCE.test(lines[i]!)) body.push(lines[i++]!);
      out.push({ kind: "code", lang: fence[1] ?? "", text: body.join("\n") });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      out.push({ kind: "heading", level: h[1]!.length, inline: parseInline(h[2]!) });
      continue;
    }
    const b = BULLET.exec(line);
    const o = b ? null : ORDERED.exec(line);
    if (b || o) {
      flush();
      const ordered = !!o;
      const items: Inline[][] = [];
      let j = i;
      for (; j < lines.length; j++) {
        const m = (ordered ? ORDERED : BULLET).exec(lines[j]!);
        if (!m) break;
        items.push(parseInline(m[1]!));
      }
      out.push({ kind: "list", ordered, items });
      i = j - 1;
      continue;
    }
    if (line.startsWith(">")) {
      flush();
      out.push({ kind: "quote", inline: parseInline(line.replace(/^>\s?/, "")) });
      continue;
    }
    para.push(line);
  }
  flush();
  return out;
}

/** Negrita (doble asterisco), cursiva (asterisco o guion bajo), codigo entre comillas invertidas y enlaces [texto](url). */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const text = () => {
    if (buf) out.push({ kind: "text", text: buf });
    buf = "";
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === "`") {
      const end = src.indexOf("`", i + 1);
      if (end > i) {
        text();
        out.push({ kind: "code", text: src.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (c === "*" && src[i + 1] === "*") {
      const end = src.indexOf("**", i + 2);
      if (end > i + 2) {
        text();
        out.push({ kind: "bold", children: parseInline(src.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if ((c === "*" || c === "_") && src[i + 1] !== c && src[i + 1] !== " " && src[i + 1] !== undefined) {
      const end = src.indexOf(c, i + 1);
      // `_` dentro de palabras (snake_case) no es cursiva.
      const wordy = c === "_" && (/\w/.test(src[i - 1] ?? "") || /\w/.test(src[end + 1] ?? ""));
      if (end > i + 1 && src[end - 1] !== " " && !wordy) {
        text();
        out.push({ kind: "em", children: parseInline(src.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    if (c === "[") {
      const m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(src.slice(i));
      if (m) {
        text();
        out.push({ kind: "link", href: m[2]!, children: parseInline(m[1]!) });
        i += m[0].length;
        continue;
      }
    }
    buf += c;
    i++;
  }
  text();
  return out;
}
