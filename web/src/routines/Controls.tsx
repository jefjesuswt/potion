// Interruptor y campo con etiqueta de las rutinas (PotionSwitch y LabeledField
// de Compose). Locales a propósito: el kit de ajustes (kit/Page.tsx, J5) aún no
// está en main; cuando entre, se sustituyen por SettingSwitch y LabeledField.
import type { ReactElement } from "react";

export function Toggle({
  checked,
  onChange,
  label,
  testid,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  testid?: string;
}): ReactElement {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testid}
      className={checked ? "rt-switch rt-switch--on" : "rt-switch"}
      onClick={() => onChange(!checked)}
    >
      <span className="rt-switch__thumb" />
    </button>
  );
}

export function Field({
  label,
  value,
  onChange,
  placeholder,
  lines = 1,
  mono = false,
  numeric = false,
  testid,
  className,
}: {
  label?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  lines?: number;
  mono?: boolean;
  numeric?: boolean;
  testid?: string;
  className?: string;
}): ReactElement {
  const common = {
    className: mono ? "kit-input rt-field__input rt-mono" : "kit-input rt-field__input",
    value,
    placeholder,
    "data-testid": testid,
    "aria-label": label ?? placeholder,
  };
  return (
    <label className={["rt-field", className].filter(Boolean).join(" ")}>
      {label && <span className="rt-field__label">{label}</span>}
      {lines > 1 ? (
        <textarea {...common} rows={lines} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input
          {...common}
          type="text"
          autoComplete="off"
          spellCheck={false}
          inputMode={numeric ? "numeric" : "text"}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
