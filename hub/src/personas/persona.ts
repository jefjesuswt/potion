import { PersonaConfig } from "../protocol/persona-config.ts";

export { PersonaConfig };
/** Una persona cargada desde disco (o implícita para sesiones sueltas): su configuración, su soul y su memoria. */
export type Persona = PersonaConfig & {
  dir: string;
  memoryDir: string;
  soul: string;
  memoryIndex: string;
  /** true para personas implícitas de sesión suelta (`loose-claude`, `loose-opencode`, `loose-agy`). */
  loose?: boolean;
};
