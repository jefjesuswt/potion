// Navegador compartido (browser.md): páginas servidas en 127.0.0.1 para el
// Chromium real del hub. Cada una cuenta al servidor lo que le pasa, que es lo
// que se comprueba: lo que llegó de verdad a la página, no lo que mandó la web.
import type { Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { ComposeHub } from "./compose-hub.ts";

export interface PageReport {
  path: string;
  clicks: number;
  text: string;
  sent: string;
  scroll: number;
  hover: boolean;
  width: number;
}
export interface Site {
  url: string;
  last: () => PageReport;
  stop: () => void;
}

const doc = (title: string, body: string, live: boolean) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title>
<style>
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#1d2733;background:#f6f8fb}
header{display:flex;align-items:center;gap:12px;height:60px;padding:0 20px;background:#1f5fae;color:#fff;font-weight:600}
main{padding:20px}#add{display:block;width:200px;height:48px;border:0;border-radius:10px;background:#1f5fae;color:#fff;font:inherit;font-weight:600}
#add:hover{background:#174a88}#q{display:block;width:100%;height:48px;margin:16px 0;padding:0 14px;border:1px solid #b9c4d2;border-radius:10px;font:inherit}
li{height:56px;margin:0 0 8px;padding:15px 14px;border-radius:10px;background:#fff;list-style:none}ul{margin:0;padding:0}
header a{color:inherit;text-decoration:none}#tick{margin-left:auto;font-variant-numeric:tabular-nums}
</style><header><a href="/about">${title}</a><span id="tick"></span></header><main>${body}</main>
<script>
const s={path:location.pathname,clicks:0,text:"",sent:"",scroll:0,hover:false,width:innerWidth};
const tell=()=>{s.scroll=Math.round(scrollY);s.width=innerWidth;navigator.sendBeacon("/report",JSON.stringify(s))};
const q=document.getElementById("q"),add=document.getElementById("add");
if(add){add.onclick=()=>{s.clicks++;add.textContent="Added "+s.clicks;tell()};add.onmouseenter=()=>{s.hover=true;tell()}}
if(q){q.oninput=()=>{s.text=q.value;tell()};q.onkeydown=e=>{if(e.key==="Enter"){s.sent=q.value;tell()}}}
addEventListener("scroll",tell);addEventListener("resize",tell);tell();
${live ? 'let n=0;setInterval(()=>{document.getElementById("tick").textContent=++n},100)' : ""}
</script></html>`;

const TODO = `<button id="add">Add task</button><input id="q" placeholder="What needs doing?" autocomplete="off"><ul>${Array.from({ length: 40 }, (_, i) => `<li>Task ${i + 1}</li>`).join("")}</ul>`;
const ABOUT = `<h1>About</h1><p>This page never changes by itself.</p>`;

export async function startSite(): Promise<Site> {
  let last: PageReport | null = null;
  const server = createServer((req, res) => {
    if (req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        last = JSON.parse(body) as PageReport;
        res.end();
      });
      return;
    }
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end(req.url === "/about" ? doc("About", ABOUT, false) : req.url === "/still" ? doc("To-do", TODO, false) : doc("To-do", TODO, true));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    last: () => last ?? { path: "", clicks: 0, text: "", sent: "", scroll: 0, hover: false, width: 0 },
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

export interface BrowserNet {
  /** Cuántos `browser.frame` han llegado. */
  frames: () => number;
  /** Corta la conexión y rechaza las nuevas hasta `down(false)`. */
  down: (v: boolean) => void;
}

/** Todo va al hub real; solo se cuentan los fotogramas y se puede cortar la conexión. */
export async function routeBrowser(page: Page): Promise<BrowserNet> {
  let frames = 0;
  let isDown = false;
  let cut: (() => void) | null = null;
  await page.routeWebSocket(/\/ws/, (ws) => {
    if (isDown) return void ws.close({ code: 1001, reason: "hub restarting" });
    const hub = ws.connectToServer();
    hub.onMessage((raw) => {
      if (String(raw).includes('"type":"browser.frame"')) frames++;
      ws.send(raw);
    });
    cut = () => void ws.close({ code: 1001, reason: "hub restarting" });
  });
  return {
    frames: () => frames,
    down: (v) => {
      isDown = v;
      if (v) cut?.();
    },
  };
}

/** Los Chromium de este hub, por su perfil dentro de su carpeta temporal. */
const profileArg = (hub: ComposeHub) => `user-data-dir=${hub.home}/`;
export const chromiums = (hub: ComposeHub): number => spawnSync("pgrep", ["-fc", profileArg(hub)], { encoding: "utf8" }).stdout.trim() === "0" ? 0 : 1;
export const killChromium = (hub: ComposeHub): void => void spawnSync("pkill", ["-f", profileArg(hub)]);

/** Una petición suelta por el WebSocket del hub, como la haría el agente u otra app. */
export async function ask(hub: ComposeHub, type: string, payload: unknown): Promise<string> {
  const ws = new WebSocket(`${hub.httpUrl.replace("http", "ws")}/ws`);
  const got = (text: string) => new Promise<string>((ok) => ws.addEventListener("message", (m) => String(m.data).includes(text) && ok(String(m.data))));
  await new Promise((ok) => ws.addEventListener("open", ok, { once: true }));
  const welcome = got('"welcome"');
  ws.send(JSON.stringify({ id: "h-1", type: "hello", payload: { token: hub.token, client: "desktop" } }));
  await welcome;
  const reply = got('"replyTo":"a-1"');
  ws.send(JSON.stringify({ id: "a-1", type, payload }));
  const out = await reply;
  ws.close();
  return out;
}

/** `new_page` de chrome-devtools-mcp: otro cliente CDP abre una página en el mismo Chromium. */
export async function openPage(hub: ComposeHub, url: string): Promise<void> {
  const processes = spawnSync("pgrep", ["-fa", profileArg(hub)], { encoding: "utf8" }).stdout;
  const port = /remote-debugging-port=(\d+)/.exec(processes)![1];
  await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
}
