import catalog from "../../../protocol/examples/tool-rules.json";
import type { PersonaProfile } from "../protocol/index.ts";

/** Reglas habituales de permisos (docs/features/permisos-persona.md), las mismas que ofrecen los clientes. */
export type RuleState = "allow" | "ask" | "deny";
type Tools = PersonaProfile["tools"];

export const TOOL_RULES: { id: string; rules: string[]; label: { en: string } }[] = catalog.rules;

/** Las reglas de un id del catálogo, o la regla tal cual si es propia (`Bash(npm test)`). */
export const rulesOf = (ruleOrId: string): string[] => TOOL_RULES.find((r) => r.id === ruleOrId)?.rules ?? [ruleOrId];

/** La etiqueta del catálogo, también si el agente escribió la regla en crudo (`Bash(rm -rf *)` → «Delete folders (rm -rf)»). */
export const labelOf = (ruleOrId: string): string =>
  TOOL_RULES.find((r) => r.id === ruleOrId || (r.rules.length === 1 && r.rules[0] === ruleOrId))?.label.en ?? ruleOrId;

export function stateOf(tools: Tools, rules: string[]): RuleState {
  if (rules.every((r) => tools.allow.includes(r))) return "allow";
  if (rules.every((r) => tools.deny.includes(r))) return "deny";
  return "ask";
}

export function withState(tools: Tools, rules: string[], state: RuleState): Tools {
  const allow = tools.allow.filter((r) => !rules.includes(r));
  const deny = tools.deny.filter((r) => !rules.includes(r));
  return { allow: state === "allow" ? [...allow, ...rules] : allow, deny: state === "deny" ? [...deny, ...rules] : deny };
}

export const sameTools = (a: Tools, b: Tools): boolean =>
  JSON.stringify([...a.allow].sort()) === JSON.stringify([...b.allow].sort()) && JSON.stringify([...a.deny].sort()) === JSON.stringify([...b.deny].sort());
