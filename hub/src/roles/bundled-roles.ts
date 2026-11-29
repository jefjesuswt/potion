import coordinador from "../../../roles/coordinador.yaml";
import revisor from "../../../roles/revisor.yaml";
import verificador from "../../../roles/verificador.yaml";
import worker from "../../../roles/worker.yaml";

/**
 * Roles que trae el repo (`roles/*.yaml`), importados para que viajen dentro del binario
 * compilado (`bun build --compile`), donde no hay carpeta `roles/` al lado.
 * Un test comprueba que esta lista coincide con los archivos de `roles/`.
 */
export const BUNDLED_ROLES: Readonly<Record<string, unknown>> = { coordinador, revisor, verificador, worker };
