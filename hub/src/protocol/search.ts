import { z } from "zod";

/** Servicios locales: estado y control de SearXNG y apagado limpio del hub (docs/features/servicios-locales.md). */
export const SearchServiceState = z.enum(["running", "stopped", "not_installed"]);
export type SearchServiceState = z.infer<typeof SearchServiceState>;

export const SearchStatus = z.object({
  url: z.string(),
  state: SearchServiceState,
  autostart: z.boolean(),
});
export type SearchStatus = z.infer<typeof SearchStatus>;

export const SearchControlAction = z.enum(["start", "stop", "restart"]);
export type SearchControlAction = z.infer<typeof SearchControlAction>;

export const SearchMessages = {
  "search.status": z.object({}),
  "search.control": z.object({ action: SearchControlAction }),
  "hub.shutdown": z.object({}),
} as const;

export const SearchResponses = {
  "search.status": SearchStatus,
  "search.control": SearchStatus,
  "hub.shutdown": z.object({}),
} as const;
