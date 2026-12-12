// Sección «Tools» del editor de personas (permisos-persona.md, ToolRulesSection
// de Compose): cada regla habitual con Allow · Ask · Deny, las propias como
// fichas «✓ regla» / «✕ regla» con su botón de quitar, y un campo para añadir.
import { useState, type ReactElement } from "react";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { Button } from "../kit/Button.tsx";
import { Icon } from "../kit/Icon.tsx";
import { LabeledField } from "../kit/Page.tsx";
import { STATES, TOOL_RULES, customRules, stateOf, withCustom, withState, withoutCustom } from "./toolRules.ts";
import type { PersonaTools } from "./types.ts";

const STATE_LABEL = { allow: "Allow", ask: "Ask", deny: "Deny" } as const;

export function ToolRulesSection({ tools, onChange }: { tools: PersonaTools; onChange: (t: PersonaTools) => void }): ReactElement {
  const [input, setInput] = useState("");
  const custom = customRules(tools);
  const add = (allowed: boolean): void => {
    onChange(withCustom(tools, input, allowed));
    setInput("");
  };
  return (
    <div className="persona-tools" data-testid="tool_rules">
      <span className="persona-group__label">Tools</span>
      {TOOL_RULES.map((rule) => {
        const state = stateOf(tools, rule);
        return (
          <div key={rule.id} className="persona-tools__rule" data-testid={`tool_rule_${rule.id}`} data-state={state}>
            <span className="persona-tools__label">{rule.label}</span>
            <div className="persona-chips">
              {STATES.map((s) => (
                <SegmentChip
                  key={s}
                  text={STATE_LABEL[s]}
                  selected={state === s}
                  testid={`tool_rule_${rule.id}_${s}`}
                  onClick={() => onChange(withState(tools, rule, s))}
                />
              ))}
            </div>
          </div>
        );
      })}
      <span className="persona-group__label">Other rules</span>
      {custom.length > 0 && (
        <div className="persona-chips">
          {custom.map((c, i) => (
            <span key={`${c.allowed}-${c.rule}`} className="persona-custom" data-testid={`tool_custom_${i}`}>
              {(c.allowed ? "✓ " : "✕ ") + c.rule}
              <button
                type="button"
                className="persona-custom__remove"
                aria-label={`Remove ${c.rule}`}
                data-testid={`tool_custom_remove_${i}`}
                onClick={() => onChange(withoutCustom(tools, c))}
              >
                <Icon name="close" size={14} />
              </button>
            </span>
          ))}
        </div>
      )}
      <LabeledField value={input} placeholder="Add a rule, e.g. Bash(npm test)" testid="tool_custom_input" onChange={setInput} />
      <div className="persona-chips">
        <Button variant="secondary" testid="tool_custom_allow" onClick={() => add(true)}>
          Allow
        </Button>
        <Button variant="secondary" testid="tool_custom_deny" onClick={() => add(false)}>
          Deny
        </Button>
      </div>
    </div>
  );
}
