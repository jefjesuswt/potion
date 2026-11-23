import { PersonaConfig } from "../protocol/persona-config.ts";

export { PersonaConfig };
/** Una persona cargada desde disco: su configuración, su soul y el índice de su memoria. */
export type Persona = PersonaConfig & {
  dir: string;
  memoryDir: string;
  soul: string;
  memoryIndex: string;
};
