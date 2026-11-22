import type { Database } from "bun:sqlite";
import type { PermissionRequest } from "../protocol/index.ts";

export type PermissionStatus = "pending" | "allow" | "deny" | "expired";

/** Registro de cada petición de permiso y su decisión (auditoría + reenvío al reconectar). */
export class PermissionRepository {
  constructor(private readonly db: Database) {}

  insert(req: PermissionRequest): void {
    this.db
      .query(
        `INSERT INTO permissions (request_id, session_id, request, status, created_at)
         VALUES ($requestId, $sessionId, $request, 'pending', $createdAt)`,
      )
      .run({ requestId: req.requestId, sessionId: req.sessionId, request: JSON.stringify(req), createdAt: req.createdAt });
  }

  resolve(requestId: string, status: Exclude<PermissionStatus, "pending">, now: number): void {
    this.db
      .query("UPDATE permissions SET status = $status, resolved_at = $now WHERE request_id = $requestId AND status = 'pending'")
      .run({ requestId, status, now });
  }

  pending(): PermissionRequest[] {
    const rows = this.db
      .query("SELECT request FROM permissions WHERE status = 'pending' ORDER BY created_at")
      .all() as { request: string }[];
    return rows.map((r) => JSON.parse(r.request) as PermissionRequest);
  }

  /** Al arrancar el hub: los permisos pendientes de procesos que ya no existen. */
  expireAllPending(now: number): number {
    return this.db
      .query("UPDATE permissions SET status = 'expired', resolved_at = $now WHERE status = 'pending'")
      .run({ now }).changes;
  }
}
