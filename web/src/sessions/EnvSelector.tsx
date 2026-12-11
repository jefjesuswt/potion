// Selector de environment (selector-environment.md): All / uno / None.
// Una sola elección para sesiones y tablero; se recuerda en el dispositivo.
import type { ReactElement } from "react";
import { ENV_ALL, ENV_NONE, envOptions, useEnvironment } from "./environment.ts";

export function EnvSelector({ envs }: { envs: { env: string | null; updatedAt: number }[] }): ReactElement {
  const { choice, choose } = useEnvironment();
  const options = envOptions(envs);
  return (
    <label data-testid="env_selector" data-choice={choice}>
      <span>Environment</span>{" "}
      <select
        aria-label="Environment"
        className="kit-select"
        value={choice}
        onChange={(e) => choose(e.target.value)}
      >
        {options.map((o) => (
          <option
            key={o.value}
            value={o.value}
            data-testid={o.value === ENV_ALL ? "env_option_all" : o.value === ENV_NONE ? "env_option_none" : "env_option"}
          >
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
