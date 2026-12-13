// Permisos de una persona sin escribir reglas (permisos-persona.md, como
// ToolRules.kt): catálogo único de protocol/examples/tool-rules.json; una
// regla está en Allow si todas sus `rules` están en allow, en Deny si todas
// están en deny, y en Ask en otro caso. Las que no son del catálogo son propias.
import catalog from "../../../protocol/examples/tool-rules.json";
import type { PersonaTools } from "./types.ts";

export interface ToolRule {
  id: string;
  rules: string[];
  label: string;
}
export type ToolRuleState = "allow" | "ask" | "deny";
export const STATES: ToolRuleState[] = ["allow", "ask", "deny"];

export const TOOL_RULES: ToolRule[] = catalog.rules.map((r) => ({ id: r.id, rules: r.rules, label: r.label.en }));
const CATALOG = new Set(TOOL_RULES.flatMap((r) => r.rules));

export function stateOf(t: PersonaTools, rule: ToolRule): ToolRuleState {
  if (rule.rules.every((r) => t.allow.includes(r))) return "allow";
  if (rule.rules.every((r) => t.deny.includes(r))) return "deny";
  return "ask";
}

export function withState(t: PersonaTools, rule: ToolRule, state: ToolRuleState): PersonaTools {
  const allow = t.allow.filter((r) => !rule.rules.includes(r));
  const deny = t.deny.filter((r) => !rule.rules.includes(r));
  if (state === "allow") return { allow: [...allow, ...rule.rules], deny };
  if (state === "deny") return { allow, deny: [...deny, ...rule.rules] };
  return { allow, deny };
}

export interface CustomRule {
  rule: string;
  allowed: boolean;
}

/** Las reglas fuera del catálogo: primero las de allow y luego las de deny, en su orden. */
export function customRules(t: PersonaTools): CustomRule[] {
  return [
    ...t.allow.filter((r) => !CATALOG.has(r)).map((rule) => ({ rule, allowed: true })),
    ...t.deny.filter((r) => !CATALOG.has(r)).map((rule) => ({ rule, allowed: false })),
  ];
}

export function withoutCustom(t: PersonaTools, c: CustomRule): PersonaTools {
  return c.allowed ? { ...t, allow: t.allow.filter((r) => r !== c.rule) } : { ...t, deny: t.deny.filter((r) => r !== c.rule) };
}

/** Añade una propia; vacía o ya presente en cualquiera de las listas, no cambia nada. */
export function withCustom(t: PersonaTools, text: string, allowed: boolean): PersonaTools {
  const rule = text.trim();
  if (!rule || t.allow.includes(rule) || t.deny.includes(rule)) return t;
  return allowed ? { ...t, allow: [...t.allow, rule] } : { ...t, deny: [...t.deny, rule] };
}

/** id de carpeta a partir del nombre: «Lía Pérez» → «lia-perez» (personaId de PersonaEditor.kt). */
export function personaId(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
