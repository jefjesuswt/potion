// Dónde y cómo trabaja la sesión, en texto: lo enseñan el resumen de la pestaña
// Agent y la pestaña Environment.
import { effortLabel, modeLabel, modelLabel } from "../chat/chatModel.ts";
import type { ModelOption, WorkspaceChanges } from "../chat/chatTypes.ts";
import type { ChatViewSession } from "../chat/ChatView.tsx";
import { folderLabel, isNoEnvironment } from "../sessions/types.ts";

export interface EnvironmentInfo {
  folder: string;
  /** Ruta completa; null en un chat sin carpeta. */
  path: string | null;
  /** null: sin cargar, sin carpeta o sin repo. */
  branch: string | null;
  /** Modelo y esfuerzo: «Haiku · Medium». */
  model: string;
  mode: string;
}

export function environmentInfo(session: ChatViewSession, models: ModelOption[], changes: WorkspaceChanges | null): EnvironmentInfo {
  const none = isNoEnvironment(session.projectDir);
  const model = modelLabel(session.model ?? "opus", models);
  return {
    folder: folderLabel(session.projectDir),
    path: none ? null : session.projectDir,
    branch: changes?.isGit && !none ? (changes.branch ?? "Detached HEAD") : null,
    model: session.effort ? `${model} · ${effortLabel(session.effort)}` : model,
    mode: modeLabel(session.permissionMode ?? "default"),
  };
}
