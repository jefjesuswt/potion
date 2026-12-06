import { z } from "zod";
import type { SearxngClient } from "../../search/searxng-client.ts";
import { DomainError } from "../../shared/domain-error.ts";
import { formatIssues } from "../../shared/format-issues.ts";
import type { ToolDef } from "../hub-toolset.ts";

const WebSearchInput = {
  query: z.string().min(1).max(400),
  language: z.string().min(1).default("auto"),
  limit: z.number().int().min(1).max(10).default(5),
};

/** Herramienta MCP de búsqueda web local vía SearXNG. */
export function searchTools(search: Pick<SearxngClient, "search">): ToolDef[] {
  return [
    {
      name: "web_search",
      description:
        "Search the web (local SearXNG). Use it instead of opening google.com in the shared browser. Returns title, url and snippet; open a result with the browser only if you need the full page.",
      group: "buscar",
      hint: "busca",
      input: WebSearchInput,
      run: (a, _h, _ctx, call) => {
        const parsed = z.object(WebSearchInput).safeParse(a);
        if (!parsed.success) throw new DomainError("invalid_payload", formatIssues(parsed.error));
        return search.search(parsed.data, call?.signal);
      },
    },
  ];
}
