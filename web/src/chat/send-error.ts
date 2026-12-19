// Un solo sitio para el código de error de envío (lo usaban SessionDetail,
// ThreadView y ChatView con el mismo if/else copiado).
export function sendErrorCode(msg: string): string {
  if (/doesn't support \/|runtime doesn't support/.test(msg)) return "command_error";
  if (/capacity/i.test(msg)) return "send_capacity_error";
  if (/runtime/i.test(msg)) return "session_runtime_error";
  if (/pending|queue/i.test(msg)) return "send_pending_error";
  return "send_error";
}
