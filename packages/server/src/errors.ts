import type { ErrorCode } from "@bored/protocol";

/** A failure that is safe to show to the player. */
export class RequestError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}
