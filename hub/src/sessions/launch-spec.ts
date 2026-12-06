import { BROWSER_MCP, BROWSER_PROMPT, BROWSER_TOOL, BROWSER_CAPABILITY, type StdioMcp } from "../browser/browser-mcp.ts";
import type { HubToolset } from "../coordinator/hub-toolset.ts";
import { type HubToolInfo } from "../coordinator/tool-groups.ts";
import type { Persona } from "../personas/persona.ts";
import { composePersonaPrompt } from "../personas/prompt-composer.ts";
import type { SessionSettings } from "../protocol/index.ts";
import type { RoleRepository } from "../roles/role-repository.ts";
import type { RuntimeCapabilities, RuntimeStartSpec } from "../runtime/agent-runtime.ts";
import type { SessionRecord } from "../store/session-repository.ts";
import { UNIVERSAL_HUB_TOOLS } from "../questions/clarify-tool.ts";
import { CREW_TOOLS } from "../crew/crew-tools.ts";

export type ResumeOptions = { resumeId?: string; fork?: boolean };

/**
 * Arma lo que el runtime necesita para lanzar una sesión: prompt (persona + rol + memoria),
 * herramientas prohibidas del rol y herramientas del hub que el rol puede usar.
 * Para sesiones sueltas (`persona.loose`), no añade alma, memoria, rol ni herramientas del hub.
 */
export class LaunchSpecBuilder {
  constructor(
    private readonly roles: RoleRepository,
    private readonly tools: HubToolset,
    private readonly user: { read(): string },
    /** El MCP del navegador compartido del proyecto (lo arranca si hace falta); null si no hay Chromium. */
    private readonly browser?: (projectDir: string) => StdioMcp | null,
  ) {}

  build(record: SessionRecord, persona: Persona, caps: RuntimeCapabilities, resume?: ResumeOptions): RuntimeStartSpec {
    const settings: SessionSettings = { model: record.model || persona.model, effort: record.effort, permissionMode: record.permissionMode };
    const resumeId = resume?.resumeId ?? record.runtimeSessionId ?? undefined;
    const fork = resume?.fork ? true : undefined;
    if (persona.loose) {
      return {
        persona,
        projectDir: record.projectDir,
        settings,
        systemPromptAppend: "",
        resumeId,
        fork,
      };
    }
    const role = this.roles.get(persona.role);
    // Un runtime sin herramientas del hub no las recibe ni se le prometen en el prompt.
    const hubTools = caps.hubTools
      ? this.tools.forSession({ sessionId: record.id, personaId: persona.id, projectDir: record.projectDir }, [...role.hubTools, ...UNIVERSAL_HUB_TOOLS, ...CREW_TOOLS])
      : [];
    const browser = caps.hubTools && role.hubTools.includes(BROWSER_TOOL) ? (this.browser?.(record.projectDir) ?? null) : null;
    // El navegador no es una herramienta del hub: entra en el mapa como capacidad externa (0051 §1).
    const capabilities: HubToolInfo[] = [
      ...hubTools.map((t) => ({ name: t.name, group: t.group, hint: t.hint })),
      ...(browser ? [BROWSER_CAPABILITY] : []),
    ];
    const prompt = composePersonaPrompt(persona, role, capabilities, this.user.read());
    return {
      persona,
      projectDir: record.projectDir,
      settings,
      systemPromptAppend: browser ? `${prompt}\n\n${BROWSER_PROMPT}` : prompt,
      resumeId,
      extraDeniedTools: role.denyTools,
      hubTools,
      mcpServers: browser ? { [BROWSER_MCP]: browser } : undefined,
    };
  }
}

/** Título de sesión a partir del primer mensaje, como hace Claude: la primera línea, recortada. */
export function titleFrom(text?: string): string | undefined {
  const line = text?.trim().split("\n")[0]?.trim();
  if (!line) return undefined;
  return line.length <= 48 ? line : line.slice(0, 47).trimEnd() + "…";
}

/** Ajustes de una sesión nueva: los indicados al crearla y, para el resto, los de la persona. */
export function settingsFor(persona: Persona, input: Partial<SessionSettings> = {}): SessionSettings {
  return {
    model: input.model ?? persona.model,
    effort: input.effort !== undefined ? input.effort : (persona.effort ?? null),
    permissionMode: input.permissionMode ?? persona.permissionMode,
  };
}
