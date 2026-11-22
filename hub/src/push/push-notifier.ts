/** Botón de una notificación: una petición HTTP (la hace el teléfono) o abrir un enlace. */
export type PushAction =
  | { kind: "http"; label: string; url: string; body: string; clear: boolean }
  | { kind: "view"; label: string; url: string };

export type PushMessage = {
  title: string;
  message: string;
  /** 1 = mínima … 5 = máxima. */
  priority: 1 | 2 | 3 | 4 | 5;
  tags: string[];
  actions: PushAction[];
  click?: string;
  /** Id estable para poder retirar la notificación luego (p. ej. el requestId de un permiso). */
  sequenceId?: string;
};

/** Puerto hacia un servicio de notificaciones push (ntfy hoy). */
export interface PushNotifier {
  send(message: PushMessage): Promise<void>;
  /** Retira una notificación ya enviada (se resolvió desde la app). */
  retract(sequenceId: string): Promise<void>;
}
