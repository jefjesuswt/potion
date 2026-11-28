import { DomainError } from "../shared/domain-error.ts";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type SearchQuery = {
  query: string;
  language?: string;
  limit?: number;
};

export type SearchResultItem = {
  title: string;
  url: string;
  snippet: string;
};

export type SearchResponse = {
  results: SearchResultItem[];
};

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_LANGUAGE = "auto";
const DEFAULT_LIMIT = 5;
const SNIPPET_MAX = 300;

type RawSearxngPayload = {
  results?: Array<{ title?: unknown; url?: unknown; content?: unknown }>;
};

/** Cliente HTTP de SearXNG local (`/search?format=json`). `fetch` es inyectable para tests. */
export class SearxngClient {
  readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;

  constructor(opts: { baseUrl: string; fetch?: FetchLike; timeoutMs?: number }) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.fetchImpl = opts.fetch ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async search(input: SearchQuery, signal?: AbortSignal): Promise<SearchResponse> {
    const language = input.language ?? DEFAULT_LANGUAGE;
    const limit = input.limit ?? DEFAULT_LIMIT;
    const params = new URLSearchParams({
      q: input.query,
      format: "json",
      language,
      pageno: "1",
    });
    const endpoint = `${this.baseUrl}/search?${params.toString()}`;
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

    let res: Response;
    try {
      res = await this.fetchImpl(endpoint, { method: "GET", signal: combined });
    } catch {
      throw new DomainError(
        "unavailable",
        `web_search: SearXNG is not reachable at ${this.baseUrl} (is the container running?)`,
      );
    }

    if (!res.ok) {
      throw new DomainError(
        "unavailable",
        `web_search: SearXNG returned HTTP ${res.status} at ${this.baseUrl}`,
      );
    }

    let body: RawSearxngPayload;
    try {
      body = (await res.json()) as RawSearxngPayload;
    } catch {
      throw new DomainError(
        "unavailable",
        `web_search: SearXNG returned invalid JSON from ${this.baseUrl}`,
      );
    }

    const raw = Array.isArray(body.results) ? body.results : [];
    const results: SearchResultItem[] = [];
    for (const item of raw) {
      if (results.length >= limit) break;
      const url = typeof item.url === "string" ? item.url.trim() : "";
      if (!url) continue;
      const title = typeof item.title === "string" ? item.title.trim() : "";
      const content = typeof item.content === "string" ? item.content.trim() : "";
      results.push({ title, url, snippet: content.slice(0, SNIPPET_MAX) });
    }
    return { results };
  }
}
