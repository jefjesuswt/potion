// Campo de texto del detalle con su botón redondo de enviar dentro
// (SuggestingPromptField + RoundIconButton de Compose): comentarios y
// «Message the worker». Enter envía; Mayús+Enter, salto de línea.
import type { ReactElement } from "react";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";

export function PromptBox({
  value,
  onChange,
  onSend,
  placeholder,
  disabled = false,
  fieldTestid,
  sendTestid,
  sendLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  placeholder: string;
  disabled?: boolean;
  fieldTestid: string;
  sendTestid: string;
  sendLabel: string;
}): ReactElement {
  return (
    <div className="board-prompt">
      <textarea
        data-testid={fieldTestid}
        className="board-prompt__field"
        placeholder={placeholder}
        aria-label={placeholder}
        rows={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
      />
      <div className="board-prompt__bar">
        <IconButton label={sendLabel} size={32} fill="primary" testid={sendTestid} disabled={disabled || value.trim() === ""} onClick={onSend}>
          <Icon name="send" size={16} />
        </IconButton>
      </div>
    </div>
  );
}
