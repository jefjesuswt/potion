// Menú desplegable y select con estilo propio (Menus.kt de Compose: caja surface2
// redondeada md con borde y sombra, opciones con la marca a la derecha). Sustituye
// al <select> nativo. Teclado: flechas, Inicio/Fin, Enter/Espacio, Escape.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon.tsx";

export function MenuOption({
  label,
  selected = false,
  description,
  icon,
  testid,
  disabled = false,
  onSelect,
}: {
  label: string;
  selected?: boolean;
  description?: string;
  /** Icono de 16 a la izquierda (MenuOption(icon) de Compose). */
  icon?: IconName;
  testid?: string;
  disabled?: boolean;
  onSelect: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      data-testid={testid}
      disabled={disabled}
      className={selected ? "kit-menu__option kit-menu__option--selected" : "kit-menu__option"}
      onClick={onSelect}
    >
      {icon && <Icon name={icon} size={16} className="kit-menu__icon" />}
      <span className="kit-menu__text">
        <span className="kit-menu__label">{label}</span>
        {description && <span className="kit-menu__desc">{description}</span>}
      </span>
      {selected && <Icon name="check" size={16} />}
    </button>
  );
}

/** Caja del menú pegada a su ancla; se cierra al pulsar fuera o con Escape.
 * El ancla y el menú van dentro de un mismo contenedor con `data-menu-host`. */
export function Menu({
  open,
  onClose,
  label,
  align = "start",
  testid,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  align?: "start" | "end";
  testid?: string;
  children: ReactNode;
}): ReactElement | null {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const box = ref.current;
    const first = box?.querySelector<HTMLElement>('[aria-selected="true"]') ?? box?.querySelector<HTMLElement>('[role="option"]');
    first?.focus();
    const away = (e: PointerEvent) => {
      // El ancla y el menú viven dentro del mismo [data-menu-host].
      const host = box?.closest("[data-menu-host]") ?? box;
      if (host && !host.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, onClose]);
  if (!open) return null;
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => items[(i + items.length) % items.length]?.focus();
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      go(at + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      go(at - 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      go(0);
    } else if (e.key === "End") {
      e.preventDefault();
      go(items.length - 1);
    }
  };
  return (
    <div ref={ref} role="listbox" aria-label={label} data-testid={testid} className={`kit-menu kit-menu--${align}`} onKeyDown={onKey}>
      {children}
    </div>
  );
}

/** Select sin control nativo: el valor como botón de texto con su flecha y el menú debajo. */
export function Select({
  label,
  value,
  options,
  onChange,
  testid = "kit_select",
  className,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string; testid?: string }>;
  onChange: (value: string) => void;
  testid?: string;
  className?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const id = useId();
  const current = options.find((o) => o.value === value)?.label ?? value;
  return (
    <div className={["kit-select-menu", className].filter(Boolean).join(" ")} data-testid={testid} data-choice={value} data-menu-host="">
      <button
        type="button"
        className="kit-select-menu__button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${label}: ${current}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="kit-select-menu__value">{current}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      <div id={id}>
        <Menu open={open} onClose={() => setOpen(false)} label={label}>
          {options.map((o) => (
            <MenuOption
              key={o.value}
              label={o.label}
              selected={o.value === value}
              testid={o.testid}
              onSelect={() => {
                setOpen(false);
                onChange(o.value);
              }}
            />
          ))}
        </Menu>
      </div>
    </div>
  );
}
