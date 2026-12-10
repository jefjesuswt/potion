// Tests del modelo puro del chat: cada estado de los mapas 1.1.
// Sin DOM: solo lógica (el render se prueba en Playwright contra el hub de prueba).
import { describe, expect, test } from "bun:test";
import {
  ATTACH_LIMITS,
  attachmentKindOf,
  cardStatusTone,
  contextFraction,
  effortLabel,
  environmentLabel,
  formatAttachmentSize,
  LIVE_STATES,
  modelGroupKey,
  modelLabel,
  modeLabel,
  parseVerdict,
  potionNoticeText,
  potionTopicLabel,
  providerLabel,
  scanCardLinks,
  validateAttachments,
  type CardRef,
} from "./chatModel.ts";

const cardA: CardRef = { id: "0a7e525d-9bc9-4fa1-adf2-dfb856381338", title: "Login validates the email", status: "review", archived: false };
const cardB: CardRef = { id: "0a7e525d-1111-4222-8333-444455556666", title: "Otra con mismo prefijo", status: "backlog", archived: false };
const archived: CardRef = { id: "deadbeef-0000-4000-8000-999988887777", title: "Vieja archivada", status: "done", archived: true };

describe("chat header (chat.md estado 1)", () => {
  test("stop_session solo en sesiones vivas", () => {
    for (const s of ["queued", "starting", "idle", "running", "waiting_permission"]) expect(LIVE_STATES.has(s)).toBe(true);
    expect(LIVE_STATES.has("stopped")).toBe(false);
    expect(LIVE_STATES.has("error")).toBe(false);
  });
});

describe("enlaces a tarjetas (chat.md estados 5–9)", () => {
  const one = [cardA];
  test("card:<id> pinta chip con el corto (estado 5)", () => {
    const parts = scanCardLinks("mira card:0a7e525d-9bc9-4fa1-adf2-dfb856381338 ya", one);
    expect(parts.some((p) => p.kind === "card" && p.kind === "card" && p.short === "0a7e525d")).toBe(true);
  });
  test("vale entre comillas simples de código en línea (estado 5)", () => {
    const parts = scanCardLinks("el agente escribe `card:0a7e525d` y listo", one);
    expect(parts.filter((p) => p.kind === "card").length).toBe(1);
  });
  test("en bloque cercado sale literal (estado 5)", () => {
    const parts = scanCardLinks("```\ncard:0a7e525d\n```", one);
    expect(parts.some((p) => p.kind === "card")).toBe(false);
  });
  test("archivada también da chip; la marca la pone el detalle (estado 6)", () => {
    const parts = scanCardLinks("card:deadbeef ya se hizo", [archived]);
    const hit = parts.find((p) => p.kind === "card");
    expect(hit?.kind === "card" && hit.card.archived).toBe(true);
  });
  test("id inexistente y sha suelto quedan como texto (estado 7)", () => {
    expect(scanCardLinks("card:deadbeef nada", one).some((p) => p.kind === "card")).toBe(false);
    expect(scanCardLinks("commit 9f3a1c2e roto", one).some((p) => p.kind === "card")).toBe(false);
  });
  test("prefijo ambiguo: sin chip (estado 8)", () => {
    expect(scanCardLinks("mira 0a7e525d dime", [cardA, cardB]).some((p) => p.kind === "card")).toBe(false);
    expect(scanCardLinks("mira 0a7e525d dime", one).filter((p) => p.kind === "card").length).toBe(1);
  });
  test("sin proyecto no se resuelve: el llamador pasa lista vacía (estado 9)", () => {
    expect(scanCardLinks("mira card:0a7e525d", []).some((p) => p.kind === "card")).toBe(false);
  });
});

describe("avisos y veredictos (mensajes-del-sistema.md estados 1–6)", () => {
  test("temas conocidos y hub nuevo", () => {
    expect(potionTopicLabel("child_turn")).toBe("Agent update");
    expect(potionTopicLabel("gate")).toBe("Gate");
    expect(potionTopicLabel("verdict")).toBe("Review verdict");
    expect(potionTopicLabel("review")).toBe("Review request");
    expect(potionTopicLabel("loquesea")).toBe("Potion");
    expect(potionTopicLabel(null)).toBe("Potion");
  });
  test("el aviso pierde el prefijo [potion]", () => {
    expect(potionNoticeText("[potion] hola")).toBe("hola");
    expect(potionNoticeText("hola")).toBe("hola");
  });
  test("veredicto al final se separa (estado 5)", () => {
    const v = parseVerdict('El diff hace lo pedido salvo un caso.\n\n{"verdict":"FAIL","reason":"El botón sigue activo."}');
    expect(v?.verdict).toBe("FAIL");
    expect(v?.text).toBe("El diff hace lo pedido salvo un caso.");
    expect(v?.reason).toBe("El botón sigue activo.");
  });
  test("veredicto en bloque json también vale", () => {
    const v = parseVerdict('texto\n\n```json\n{"verdict":"PASS","reason":"ok"}\n```');
    expect(v?.verdict).toBe("PASS");
    expect(v?.text).toBe("texto");
  });
  test("json que no es veredicto o no está al final se deja tal cual", () => {
    expect(parseVerdict('{"a":1}')).toBe(null);
    expect(parseVerdict('{"verdict":"FAIL"} y luego más texto')).toBe(null);
    expect(parseVerdict('{"verdict":"MAYBE"}')).toBe(null);
  });
});

describe("pie del entorno (pie-del-compositor.md)", () => {
  test("repo git: carpeta + rama (estado 1)", () => {
    const l = environmentLabel({ projectDir: "/home/u/coding/potion", isGit: true, branch: "main" });
    expect(l.folder).toBe("potion");
    expect(l.branch).toBe("main");
  });
  test("worktree: rama potion/<id> + marca (estado 2)", () => {
    const l = environmentLabel({ projectDir: "/home/u/.potion/worktrees/x", isGit: true, branch: "potion/abc", worktree: true });
    expect(l.branch).toBe("potion/abc");
    expect(l.worktree).toBe(true);
  });
  test("carpeta sin git: sin rama (estado 3)", () => {
    expect(environmentLabel({ projectDir: "/tmp/notas", isGit: false, branch: null }).branch).toBe(null);
  });
  test("sin entorno: gris (estado 4)", () => {
    const l = environmentLabel({ projectDir: "/x/.potion/chats/a", isGit: false, branch: null, chat: true });
    expect(l.folder).toBe("No environment");
    expect(l.empty).toBe(true);
  });
});

describe("modelo y esfuerzo (menu-modelo-elegido.md)", () => {
  test("etiquetas como en nativos", () => {
    expect(modelLabel("opus")).toBe("Opus 5.5");
    expect(modelLabel("opencode-go/deepseek-v4.1-flash")).toBe("deepseek-v4.1-flash");
    expect(modelLabel("x", [{ value: "x", displayName: "Mi modelo" }])).toBe("Mi modelo");
    expect(effortLabel(null)).toBe("Default");
    expect(effortLabel("xhigh")).toBe("Extra high");
    expect(modeLabel("default")).toBe("Manual");
    expect(modeLabel("plan")).toBe("Plan");
  });
  test("agrupación por proveedor", () => {
    expect(modelGroupKey("opencode-go/a", "opencode")).toBe("opencode-go");
    expect(modelGroupKey("haiku", "claude")).toBe("claude");
    expect(modelGroupKey("Gemini-3-pro", "agy")).toBe("gemini");
    expect(providerLabel("opencode-go")).toBe("OpenCode Go");
  });
});

describe("adjuntos (contexto-del-agente.md estados 17–23)", () => {
  test("clases por mime y extensión", () => {
    expect(attachmentKindOf("image/png", "c.png")).toBe("image");
    expect(attachmentKindOf("application/pdf", "i.pdf")).toBe("pdf");
    expect(attachmentKindOf("text/markdown", "n.md")).toBe("text");
    expect(attachmentKindOf("application/octet-stream", "n.md")).toBe("text");
    expect(attachmentKindOf("image/svg+xml", "i.svg")).toBe(null);
    expect(attachmentKindOf("application/zip", "p.zip")).toBe(null);
  });
  test("topes: 9 archivos, total e imagen grande (estado 22)", () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ name: `a${i}.md`, mime: "text/plain", size: 10 }));
    const msg = (r: ReturnType<typeof validateAttachments>) => (r && "message" in r ? r.message : r?.kind);
    expect(msg(validateAttachments(0, 0, nine))).toBe("Max 8 files, 40 MB per message");
    expect(msg(validateAttachments(0, 0, [{ name: "g.png", mime: "image/png", size: 11_000_000 }]))).toBe("Max 10 MB per image");
    expect(validateAttachments(0, 0, [{ name: "g.png", mime: "image/png", size: 1_200_000 }])).toBe(null);
    expect(ATTACH_LIMITS.maxFiles).toBe(8);
  });
  test("svg/zip no se suben (estado 23)", () => {
    expect(validateAttachments(0, 0, [{ name: "i.svg", mime: "image/svg+xml", size: 10 }])?.kind).toBe("unsupported");
  });
  test("tamaños en decimal como el feature map", () => {
    expect(formatAttachmentSize(1_200_000)).toBe("1.2 MB");
    expect(formatAttachmentSize(4_000)).toBe("4 KB");
  });
  test("contexto: fracción 0–1", () => {
    expect(contextFraction(100_000)).toBe(0.5);
    expect(contextFraction(999_999_999)).toBe(1);
  });
});

describe("chip de tarjeta con el color del estado (chat.md estado 5)", () => {
  test("tonos como en nativos (BoardTile.tone)", () => {
    expect(cardStatusTone("verified")).toBe("ok");
    expect(cardStatusTone("done")).toBe("ok");
    expect(cardStatusTone("review")).toBe("info");
    expect(cardStatusTone("blocked")).toBe("warn");
    expect(cardStatusTone("backlog")).toBe("neutral");
    expect(cardStatusTone("ready")).toBe("neutral");
  });
});
