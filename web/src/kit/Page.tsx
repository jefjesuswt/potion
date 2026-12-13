// Bloques de una página de ajustes (Page.kt de Compose): etiqueta en
// mayúsculas + tarjeta de grupo (PageSection), fila con etiqueta y control a
// la derecha (SettingRow), segmentos (SettingChoices), interruptor
// (SettingSwitch), valor de solo lectura con flecha (SettingSelect), barra de
// uso (ProgressBar) y campo con etiqueta (LabeledField). Sin controles nativos
// a la vista: el interruptor es un botón role=switch.
import type { ReactElement, ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import "./page.css";

export function SectionLabel({ children, testid }: { children: ReactNode; testid?: string }): ReactElement {
  return (
    <h2 className="kit-section-label" data-testid={testid}>
      {children}
    </h2>
  );
}

export function PageSection({
  title,
  description,
  action,
  testid,
  children,
}: {
  title: string;
  description?: string;
  /** Botón a la derecha de la etiqueta (p. ej. «Look for learnings»). */
  action?: ReactNode;
  testid?: string;
  children: ReactNode;
}): ReactElement {
  return (
    <section className="kit-page-section" data-testid={testid}>
      <div className="kit-page-section__head">
        <SectionLabel>{title}</SectionLabel>
        {action}
      </div>
      {description && <p className="kit-page-section__desc">{description}</p>}
      <div className="kit-group-card">{children}</div>
    </section>
  );
}

export function SettingRow({
  label,
  detail,
  testid,
  children,
}: {
  label: string;
  detail?: string;
  testid?: string;
  children?: ReactNode;
}): ReactElement {
  return (
    <div className="kit-setting-row" data-testid={testid}>
      <div className="kit-setting-row__text">
        <span className="kit-setting-row__label">{label}</span>
        {detail && <span className="kit-setting-row__detail">{detail}</span>}
      </div>
      {children}
    </div>
  );
}

export function SettingChoices<T extends string>({
  options,
  selected,
  onSelect,
  label,
  tagPrefix,
}: {
  options: Array<{ value: T; label: string }>;
  selected: T;
  onSelect: (value: T) => void;
  label: string;
  tagPrefix: string;
}): ReactElement {
  return (
    <div className="kit-choices" role="radiogroup" aria-label={label} data-testid={tagPrefix}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === selected}
          data-testid={`${tagPrefix}_${o.value}`}
          className={o.value === selected ? "kit-choices__opt kit-choices__opt--on" : "kit-choices__opt"}
          onClick={() => onSelect(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingSwitch({
  checked,
  onChange,
  label,
  testid,
}: {
  checked: boolean;
  onChange?: (next: boolean) => void;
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
      disabled={!onChange}
      className={checked ? "kit-switch kit-switch--on" : "kit-switch"}
      onClick={() => onChange?.(!checked)}
    >
      <span className="kit-switch__thumb" />
    </button>
  );
}

/** Valor de solo lectura con aspecto de desplegable (aún no se cambia desde la app). */
export function SettingSelect({ value, testid }: { value: string; testid?: string }): ReactElement {
  return (
    <span className="kit-setting-select" data-testid={testid}>
      {value}
      <Icon name="chevron-down" size={12} />
    </span>
  );
}

export function ProgressBar({
  fraction,
  tone = "info",
  testid,
  className,
}: {
  fraction: number;
  tone?: "info" | "warn" | "err";
  testid?: string;
  className?: string;
}): ReactElement {
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  return (
    <span className={["kit-progress", className].filter(Boolean).join(" ")} data-testid={testid} data-tone={tone}>
      <span className={`kit-progress__fill kit-progress__fill--${tone}`} style={{ width: `${pct}%` }} />
    </span>
  );
}

export function LabeledField({
  label,
  value,
  onChange,
  placeholder,
  lines = 1,
  max,
  readOnly = false,
  password = false,
  testid,
  className,
  inputMode,
}: {
  label?: string;
  value: string;
  onChange?: (next: string) => void;
  placeholder?: string;
  lines?: number;
  max?: number;
  readOnly?: boolean;
  password?: boolean;
  testid?: string;
  className?: string;
  inputMode?: "numeric" | "text";
}): ReactElement {
  const set = (v: string): void => {
    if (max === undefined || v.length <= max) onChange?.(v);
  };
  const common = {
    className: "kit-field__input",
    value,
    placeholder,
    readOnly: readOnly || !onChange,
    "data-testid": testid,
    "aria-label": label ?? placeholder,
  };
  return (
    <label className={["kit-field", className].filter(Boolean).join(" ")}>
      {label && <span className="kit-field__label">{label}</span>}
      {lines > 1 ? (
        <textarea {...common} rows={lines} onChange={(e) => set(e.target.value)} />
      ) : (
        <input
          {...common}
          type={password ? "password" : "text"}
          autoComplete="off"
          inputMode={inputMode}
          onChange={(e) => set(e.target.value)}
        />
      )}
    </label>
  );
}
