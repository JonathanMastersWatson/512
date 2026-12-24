import type { Request, Response, NextFunction } from "express";
import { DeliveryError } from "./handoff-auth";

/**
 * Intake refusal for the one key the canonical hash cannot represent.
 *
 * The kernel's canonicalisation (kernel-512/src/canonical.ts) builds its
 * sorted copy into a plain object and assigns key by key. A string-valued
 * "__proto__" key is swallowed by the prototype setter: it never becomes an
 * own property, never appears in the canonical form, and never enters the
 * hash. Two payloads differing only by a "__proto__" key therefore hash
 * identically — content the caller supplied would be silently unhashed.
 *
 * The kernel is not changed by this layer. Instead, every request body is
 * scanned here, at intake, before any route handler, validation, or hashing
 * runs, and a body carrying the key at any depth is refused in the open with
 * a stable code. Ordinary payloads pass untouched and hash exactly as before.
 */
export const PROTO_KEY = "__proto__";

function scanForProtoKey(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) scanForProtoKey(item);
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (key === PROTO_KEY) {
        throw new DeliveryError(
          422,
          `The request body contains a "${PROTO_KEY}" key, which the canonical record hash cannot represent; the request is refused at intake and nothing was processed.`,
          "HANDSHAKE_PROTO_KEY_REFUSED",
        );
      }
      scanForProtoKey((value as Record<string, unknown>)[key]);
    }
  }
}

/** Throws DeliveryError(HANDSHAKE_PROTO_KEY_REFUSED) if value carries a "__proto__" key at any depth. */
export function assertNoProtoKey(value: unknown): void {
  scanForProtoKey(value);
}

/**
 * Express middleware, mounted immediately after the JSON body parser: every
 * route body passes this scan before any handler, validation, or hashing.
 */
export function intakeGuard(req: Request, _res: Response, next: NextFunction): void {
  try {
    if (req.body !== undefined) assertNoProtoKey(req.body);
    next();
  } catch (error) {
    next(error);
  }
}
