import { z } from "zod";

/** Navegador compartido por agente y usuario, uno por carpeta de proyecto (docs/decisions/0042). */
export const BrowserTab = z.object({ targetId: z.string(), url: z.string(), title: z.string() });
export type BrowserTab = z.infer<typeof BrowserTab>;

export const BrowserState = z.object({
  projectDir: z.string(),
  /** false: no hay Chromium para este proyecto (no se abrió o se cayó). */
  running: z.boolean(),
  tabs: z.array(BrowserTab),
  activeTargetId: z.string().nullable(),
  /** Por qué no está corriendo (Chromium no instalado, se cayó…). */
  error: z.string().nullable(),
});
export type BrowserState = z.infer<typeof BrowserState>;

export const ArtifactVersion = z.object({ version: z.number().int().min(1), createdAt: z.number(), sessionId: z.string().nullable() });
export const Artifact = z.object({
  projectDir: z.string(),
  name: z.string(),
  title: z.string(),
  /** Archivo de entrada, relativo a la carpeta de la versión (p. ej. `index.html`). */
  entry: z.string(),
  latest: z.number().int().min(1),
  versions: z.array(ArtifactVersion),
});
export type Artifact = z.infer<typeof Artifact>;

/** Nombre de artefacto: va en la ruta, así que solo minúsculas, cifras y guiones. */
export const ArtifactName = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/, "lowercase letters, digits and dashes");

const Project = { projectDir: z.string().min(1) };

/**
 * `projectDir` reservado del visor de artefactos: un Chromium aparte, solo para ver artefactos (el agente no
 * lo toca). Sus pestañas, fotogramas e input usan los mismos mensajes `browser.*` con este valor.
 */
export const ARTIFACT_VIEWER = "potion:artifact-viewer";
const Modifiers = z.number().int().min(0).max(15).default(0); // CDP: Alt=1, Ctrl=2, Meta=4, Shift=8

export const BrowserMessages = {
  /** Devuelve el estado; con `start`, abre Chromium para el proyecto si no estaba. */
  "browser.open": z.object({ ...Project, start: z.boolean().default(true) }),
  /**
   * La app está mirando: el hub emite `browser.frame` de la pestaña activa durante 60 s.
   * Repetir cada ~20 s mientras se vea. `width`/`height`: tamaño de la vista en px CSS.
   */
  "browser.watch": z.object({ ...Project, width: z.number().int().min(200).max(4096), height: z.number().int().min(150).max(4096) }),
  "browser.unwatch": z.object(Project),
  "browser.navigate": z.object({ ...Project, url: z.string().min(1) }),
  "browser.history": z.object({ ...Project, action: z.enum(["back", "forward", "reload"]) }),
  "browser.selectTab": z.object({ ...Project, targetId: z.string() }),
  /** Ratón en coordenadas de la página (px CSS del último frame). */
  "browser.mouse": z.object({
    ...Project,
    type: z.enum(["mousePressed", "mouseReleased", "mouseMoved", "mouseWheel"]),
    x: z.number(),
    y: z.number(),
    button: z.enum(["none", "left", "middle", "right"]).default("none"),
    clickCount: z.number().int().min(0).max(3).default(0),
    deltaX: z.number().default(0),
    deltaY: z.number().default(0),
    modifiers: Modifiers,
  }),
  /** Una tecla: `key` con nombres DOM ("Enter", "Backspace", "a"); `text` si escribe algo. */
  "browser.key": z.object({ ...Project, key: z.string().min(1).max(32), text: z.string().max(16).optional(), modifiers: Modifiers }),
  "artifacts.list": z.object(Project),
  /** Lo usa la herramienta `artifact_publish`: copia la entrada y sus recursos a una versión nueva. */
  "artifact.publish": z.object({
    ...Project,
    name: ArtifactName,
    title: z.string().max(120).optional(),
    entry: z.string().min(1),
    assets: z.array(z.string().min(1)).max(200).default([]),
  }),
  /** Abre el artefacto (la última versión, o `version`) en el navegador del proyecto. */
  "artifact.open": z.object({ ...Project, name: ArtifactName, version: z.number().int().min(1).optional() }),
  /** Lo muestra en el visor de artefactos (`ARTIFACT_VIEWER`), no en el navegador del proyecto. */
  "artifact.view": z.object({ ...Project, name: ArtifactName, version: z.number().int().min(1).optional() }),
  /** Enlace firmado (ruta relativa al hub) para abrirlo fuera del hub, p. ej. en el WebView de Android. */
  "artifact.link": z.object({ ...Project, name: ArtifactName, version: z.number().int().min(1).optional() }),
  /** Vista previa PNG de la última versión (se genera la primera vez y se guarda). */
  "artifact.thumbnail": z.object({ ...Project, name: ArtifactName }),
} as const;

export const BrowserResponses = {
  "browser.open": BrowserState,
  "browser.watch": z.null(),
  "browser.unwatch": z.null(),
  "browser.navigate": z.null(),
  "browser.history": z.null(),
  "browser.selectTab": z.null(),
  "browser.mouse": z.null(),
  "browser.key": z.null(),
  "artifacts.list": z.array(Artifact),
  /** `url`: dirección local del hub que abre esa versión (vale para el navegador del hub). */
  "artifact.publish": z.object({ artifact: Artifact, url: z.string() }),
  "artifact.open": BrowserState,
  /** Estado del visor: `projectDir` es `ARTIFACT_VIEWER`. */
  "artifact.view": BrowserState,
  /** `path`: `/artifacts/<exp>.<firma>/...`; la app le pone delante el host con el que ya habla. */
  "artifact.link": z.object({ path: z.string() }),
  /** null: no se pudo generar (Chromium no está o la página falló). `data`: PNG en base64. */
  "artifact.thumbnail": z.object({ version: z.number().int(), data: z.string() }).nullable(),
} as const;

export const BrowserEvents = {
  /** Pestañas, URL, título o si está corriendo cambiaron. */
  "browser.changed": BrowserState,
  /** Un fotograma JPEG (base64) de la pestaña activa; `width`/`height` en px CSS de la página. */
  "browser.frame": z.object({ projectDir: z.string(), targetId: z.string(), data: z.string(), width: z.number(), height: z.number() }),
  /** Se publicó una versión nueva de un artefacto. */
  "artifact.changed": Artifact,
} as const;
