// Exports the manual as an Obsidian-style vault, to read it in a Markdown vault app (e.g. Folio on the phone).
//   bun scripts/export-vault.ts [out-dir]      (default: vault/Potion Guía)
// VitePress syntax becomes Obsidian syntax: ::: tip → > [!tip], ![](/capturas/x) → ![[capturas/x]],
// ./page#anchor → [[NN Title#Heading|text]], and the layout-only HTML (<div class="pareja">…) goes away.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const OUT = process.argv[2] ?? join(ROOT, "vault", "Potion Guía");

// Reading order = the site's sidebar (config.mts), so the vault's file tree reads like the guide.
const config = readFileSync(join(ROOT, ".vitepress/config.mts"), "utf8");
const sidebar = config.slice(config.indexOf("sidebar"));
const pages: { slug: string; title: string }[] = [];
for (const m of sidebar.matchAll(/\{ text: '([^']+)', link: '\/([^']*)' \}/g)) {
  const slug = m[2] || "index";
  if (!pages.some((p) => p.slug === slug)) pages.push({ slug, title: m[1] });
}
const fileOf = new Map(pages.map((p, i) => [p.slug.replace(/^guia\//, ""), `${String(i + 1).padStart(2, "0")} ${p.title}`]));

/** VitePress heading anchor (default slugify, close enough for our headings). */
const slugify = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-");

const sources = new Map(pages.map((p) => [p.slug.replace(/^guia\//, ""), readFileSync(join(ROOT, `${p.slug}.md`), "utf8")]));
const headingOf = (page: string, anchor: string) => {
  for (const line of (sources.get(page) ?? "").split("\n")) {
    const h = /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (h && slugify(h[1]) === anchor) return h[1].replace(/[#|^[\]]/g, "");
  }
  return undefined;
};

function convert(md: string): string {
  const out: string[] = [];
  let callout = false;
  for (const raw of md.split("\n")) {
    let line = raw;
    // Callouts: "::: tip Título" … ":::"
    const open = /^:::\s*(tip|info|warning|danger|details)\s*(.*)$/.exec(line);
    if (open) {
      const kind = open[1] === "details" ? "note" : open[1];
      out.push(`> [!${kind}]${open[2] ? ` ${open[2]}` : ""}`);
      callout = true;
      continue;
    }
    if (callout && /^:::\s*$/.test(line)) {
      callout = false;
      out.push("");
      continue;
    }
    // Layout-only HTML: side-by-side wrappers disappear; a caption paragraph becomes italics.
    if (/^\s*<\/?div[^>]*>\s*$/.test(line)) continue;
    line = line.replace(/<p class="pie">(.*?)<\/p>/g, "*$1*");
    // Images: ![alt](/capturas/a/b.png) → ![[capturas/a/b.png]]
    line = line.replace(/!\[[^\]]*\]\(\/(capturas\/[^)\s]+)\)/g, "![[$1]]");
    line = line.replace(/!\[[^\]]*\]\(\/(potion-icon\.png)\)/g, "![[$1]]");
    // Internal links: [text](./page#anchor) or (/guia/page#anchor) → [[NN Title#Heading|text]]
    line = line.replace(/\[([^\]]+)\]\((?:\.\/guia\/|\.\/|\/guia\/|\/)([\w-]+)(?:#([\w-]+))?\)/g, (all, text, page, anchor) => {
      const file = fileOf.get(page);
      if (!file) return all;
      const heading = anchor ? headingOf(page, anchor) : undefined;
      return `[[${file}${heading ? `#${heading}` : ""}|${text}]]`;
    });
    line = line.replace(/&lt;/g, "‹").replace(/&gt;/g, "›");
    out.push(callout ? `> ${line}` : line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** The site's home page is a VitePress hero: rebuilt as a plain index note. */
function indexNote(): string {
  const home = readFileSync(join(ROOT, "index.md"), "utf8");
  const tagline = /tagline:\s*(.+)/.exec(home)?.[1]?.replace(/^["']|["']$/g, "") ?? "";
  const lines = ["# Potion — Guía", "", "![[potion-icon.png]]", "", tagline, "", "## Contenido", ""];
  for (const [page, file] of fileOf) if (page !== "index") lines.push(`- [[${file}]]`);
  lines.push("", "*Exportado del manual (`manual/`) con `bun run docs:vault`.*", "");
  return lines.join("\n");
}

if (existsSync(OUT)) rmSync(OUT, { recursive: true });
mkdirSync(join(OUT, ".obsidian"), { recursive: true });
writeFileSync(join(OUT, ".obsidian", "app.json"), "{}\n"); // marks the folder as a vault
cpSync(join(ROOT, "public", "capturas"), join(OUT, "capturas"), { recursive: true });
cpSync(join(ROOT, "public", "potion-icon.png"), join(OUT, "potion-icon.png"));
writeFileSync(join(OUT, "00 Potion — Guía.md"), indexNote());
for (const [page, file] of fileOf) {
  if (page === "index") continue;
  writeFileSync(join(OUT, `${file}.md`), convert(sources.get(page)!));
}
console.log(`vault: ${OUT} (${fileOf.size - (fileOf.has("index") ? 1 : 0)} notes + index)`);
