import { DomainError } from "../shared/domain-error.ts";

export type SessionErrorCode = "not_found" | "capacity" | "invalid" | "not_live" | "forbidden";

export class SessionError extends DomainError {
  constructor(code: SessionErrorCode, message: string) {
    super(code, message);
  }
}
