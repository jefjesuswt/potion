import { BROWSER_MCP, BROWSER_PROMPT, BROWSER_TOOL, type StdioMcp } from "../browser/browser-mcp.ts";
import type { HubToolset } from "../coordinator/hub-toolset.ts";
import type { Persona } from "../personas/persona.ts";
import { composePersonaPrompt } from "../personas/prompt-composer.ts";
import type { RoleRepository } from "../roles/role-repository.ts";
import type { RuntimeCapabilities, RuntimeStartSpec } from "../runtime/agent-runtime.ts";
import type { SessionRecord } from "../store/session-repository.ts";
import { UNIVERSAL_HUB_TOOLS } from "../questions/clarify-tool.ts";

/**
 * Arma lo que el runtime necesita para lanzar una sesión: prompt (persona + rol + memoria),
 * herramientas prohibidas del rol y herramientas del hub que el rol puede usar.
 */
export class LaunchSpecBuilder {
  constructor(
    private readonly roles: RoleRepository,
    private readonly tools: HubToolset,
    private readonly user: { read(): string },
    /** El MCP del navegador compartido del proyecto (lo arranca si hace falta); null si no hay Chromium. */
    private readonly browser?: (projectDir: string) => StdioMcp | null,
  ) {}

  build(record: SessionRecord, persona: Persona, caps: RuntimeCapabilities): RuntimeStartSpec {
    const role = this.roles.get(persona.role);
    // Un runtime sin herramientas del hub no las recibe ni se le prometen en el prompt.
    const hubTools = caps.hubTools
      ? this.tools.forSession({ sessionId: record.id, personaId: persona.id, projectDir: record.projectDir }, [...role.hubTools, ...UNIVERSAL_HUB_TOOLS])
      : [];
    const browser = caps.hubTools && role.hubTools.includes(BROWSER_TOOL) ? (this.browser?.(record.projectDir) ?? null) : null;
    const prompt = composePersonaPrompt(persona, role, hubTools.map((t) => t.name), this.user.read());
    return {
      persona,
      projectDir: record.projectDir,
      settings: { model: record.model || persona.model, effort: record.effort, permissionMode: record.permissionMode },
      systemPromptAppend: browser ? `${prompt}\n\n${BROWSER_PROMPT}` : prompt,
      resumeId: record.runtimeSessionId ?? undefined,
      extraDeniedTools: role.denyTools,
      hubTools,
      mcpServers: browser ? { [BROWSER_MCP]: browser } : undefined,
    };
  }
}
