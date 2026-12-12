// Personas del hub para Ajustes (personas.list / persona.get / persona.save):
// el resumen con lo que pinta la ficha y el perfil completo que edita el editor.
import { useCallback, useEffect, useState } from "react";
import { hubRequest } from "../client/hub-request.ts";

export type PermissionMode = "default" | "acceptEdits" | "plan" | "dontAsk" | "auto";

export interface PersonaSummary {
  id: string;
  name: string;
  role: string;
  model: string;
  runtime: string;
  color?: string;
  shape?: string;
  effort?: string | null;
  permissionMode?: PermissionMode;
  memoryChars?: number;
}

export interface PersonaTools {
  allow: string[];
  deny: string[];
}

export interface PersonaProfile {
  id: string;
  name: string;
  role: string;
  runtime?: string;
  model: string;
  agent?: string;
  effort?: string;
  permissionMode?: PermissionMode;
  tools?: PersonaTools;
  maxTurns?: number;
  color?: string;
  shape?: string;
  reflect?: boolean;
  soul: string;
  memory: string;
}

/** personas.list con recarga (tras guardar en el editor o en Knowledge). */
export function usePersonaList(): { personas: PersonaSummary[] | null; error: string | null; reload: () => void } {
  const [personas, setPersonas] = useState<PersonaSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  useEffect(() => {
    let alive = true;
    hubRequest<PersonaSummary[]>("personas.list", {})
      .then((list) => {
        if (!alive) return;
        setPersonas(list);
        setError(null);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Failed to load personas."));
    return () => {
      alive = false;
    };
  }, [key]);
  const reload = useCallback(() => setKey((k) => k + 1), []);
  return { personas, error, reload };
}

export const ROLE_LABEL: Record<string, string> = {
  coordinador: "Coordinator",
  worker: "Worker",
  verificador: "Verifier",
  revisor: "Reviewer",
};
export const roleLabel = (r: string): string => ROLE_LABEL[r] ?? r;

export const RUNTIME_LABEL: Record<string, string> = { claude: "Claude", opencode: "OpenCode", agy: "Gemini (agy)" };
export const runtimeLabel = (r: string | undefined): string => RUNTIME_LABEL[r ?? "claude"] ?? r ?? "Claude";
