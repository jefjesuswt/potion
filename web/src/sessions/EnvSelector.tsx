// Selector de environment (selector-environment.md): All / uno / None.
// Una sola elección para sesiones y tablero; se recuerda en el dispositivo.
// Como EnvironmentSelector.kt: el elegido como texto con flecha y el menú del kit.
import type { ReactElement } from "react";
import { Select } from "../kit/Menu.tsx";
import { ENV_ALL, ENV_NONE, envOptions, useEnvironment } from "./environment.ts";

export function EnvSelector({ envs }: { envs: { env: string | null; updatedAt: number }[] }): ReactElement {
  const { choice, choose } = useEnvironment();
  const options = envOptions(envs).map((o) => ({
    ...o,
    testid: o.value === ENV_ALL ? "env_option_all" : o.value === ENV_NONE ? "env_option_none" : "env_option",
  }));
  return <Select label="Environment" value={choice} options={options} onChange={choose} testid="env_selector" className="env-selector" />;
}
