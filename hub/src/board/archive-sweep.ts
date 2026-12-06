import type { BoardService } from "./board-service.ts";

/** Cada cuánto se reintenta el barrido de archivo en un hub encendido (1 h). */
export const ARCHIVE_SWEEP_INTERVAL_MS = 3_600_000;

/**
 * Barrido periódico de archivo: un hub que lleva semanas encendido también archiva lo que
 * pasó a done hace más de `afterDays` días, sin esperar un reinicio. El primer barrido ya
 * se hizo al arrancar (app-workflows); este repite con el mismo criterio.
 */
export function startArchiveSweep(board: BoardService, afterDays: number, intervalMs = ARCHIVE_SWEEP_INTERVAL_MS): { stop(): void } {
  const timer = setInterval(() => board.sweepArchivable(afterDays), intervalMs);
  timer.unref?.();
  return { stop: () => clearInterval(timer) };
}
