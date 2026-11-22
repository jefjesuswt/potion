import type { PushAction, PushMessage, PushNotifier } from "./push-notifier.ts";

export type NtfyOptions = {
  /** Servidor ntfy, p. ej. https://ntfy.sh o tu instancia propia. */
  serverUrl: string;
  topic: string;
  accessToken?: string;
  fetch?: typeof fetch;
};

/** Adaptador de PushNotifier sobre ntfy (publicación JSON en la raíz del servidor). */
export class NtfyNotifier implements PushNotifier {
  private readonly base: string;
  private readonly doFetch: typeof fetch;

  constructor(private readonly o: NtfyOptions) {
    this.base = o.serverUrl.replace(/\/+$/, "");
    this.doFetch = o.fetch ?? fetch;
  }

  async send(m: PushMessage): Promise<void> {
    await this.request("POST", `${this.base}/`, {
      topic: this.o.topic,
      title: m.title,
      message: m.message,
      priority: m.priority,
      tags: m.tags,
      click: m.click,
      sequence_id: m.sequenceId,
      actions: m.actions.map(toNtfyAction),
    });
  }

  async retract(sequenceId: string): Promise<void> {
    await this.request("DELETE", `${this.base}/${encodeURIComponent(this.o.topic)}/${encodeURIComponent(sequenceId)}`);
  }

  private async request(method: string, url: string, body?: unknown): Promise<void> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.o.accessToken) headers.Authorization = `Bearer ${this.o.accessToken}`;
    const res = await this.doFetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`ntfy respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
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
