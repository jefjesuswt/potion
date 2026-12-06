import type { PushAction, PushPayload } from "../protocol/push.ts";
import type { PushNotifier } from "./push-notifier.ts";

export type NtfyOptions = {
  /** Servidor ntfy, p. ej. https://ntfy.sh o tu instancia propia. */
  serverUrl: string;
  topic: string;
  accessToken?: string;
  fetch?: typeof fetch;
};

/** Adaptador de PushNotifier sobre ntfy (publicación JSON en la raíz del servidor). Modo antiguo de 0005. */
export class NtfyNotifier implements PushNotifier {
  private readonly base: string;
  private readonly doFetch: typeof fetch;

  constructor(private readonly o: NtfyOptions) {
    this.base = o.serverUrl.replace(/\/+$/, "");
    this.doFetch = o.fetch ?? fetch;
  }

  async send(m: PushPayload): Promise<void> {
    await this.request("POST", `${this.base}/`, {
      topic: this.o.topic,
      title: m.title,
      message: m.body,
      priority: m.priority,
      tags: m.tags,
      click: clickOf(m),
      sequence_id: m.tag,
      actions: m.actions.map(toNtfyAction),
    });
  }

  async retract(tag: string): Promise<void> {
    await this.request("DELETE", `${this.base}/${encodeURIComponent(this.o.topic)}/${encodeURIComponent(tag)}`);
  }

  private async request(method: string, url: string, body?: unknown): Promise<void> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.o.accessToken) headers.Authorization = `Bearer ${this.o.accessToken}`;
    const res = await this.doFetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`ntfy answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

function clickOf(m: PushPayload): string | undefined {
  if (m.sessionId) return `potion://session/${encodeURIComponent(m.sessionId)}`;
  if (m.cardId) return `potion://card/${encodeURIComponent(m.cardId)}`;
  return undefined;
}

function toNtfyAction(a: PushAction): Record<string, unknown> {
  if (a.kind === "view") return { action: "view", label: a.label, url: a.url };
  return {
    action: "http",
    label: a.label,
    url: a.url,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: a.body,
    clear: a.clear,
  };
}
