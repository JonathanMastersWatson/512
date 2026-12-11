import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { z } from "zod";
import { initializedReturnKey } from "./return-key-store";
import { adoptingPlatform } from "./platform-registration";

export const uuid = z.string().uuid();
export const handoffIdentifier = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/);
export const hex = z.string().regex(/^[a-f0-9]{64}$/);
export const receiptSchema = z.object({
  declaration_hash: hex, terms_hash: hex, bound_at: z.string().datetime(),
  worksheet_ref: hex, kernel_checksum: hex, pinned_kernel_version: z.string().min(1),
}).strict();
export type Receipt = z.infer<typeof receiptSchema>;
/** A spoken refusal: HTTP status, one plain sentence, and a stable machine code. */
export class DeliveryError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export const digest = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export const publicKey = (raw: string) => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(raw) || Buffer.from(raw, "base64url").length !== 32)
    throw new DeliveryError(503, "Ed25519 public-key configuration is invalid.", "HANDSHAKE_PRIME_KEY_INVALID");
  return createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: raw }, format: "jwk" });
};
export const launchClaims = z.object({
  handoff_id: handoffIdentifier, return_destination: z.string().url(), aud: z.literal("512-handshake"),
  iat: z.number().int(), exp: z.number().int(), jti: uuid,
  answers: z.record(z.string().max(160), z.unknown()).optional(),
  declaration_complete: z.boolean().optional(),
  consent: z.unknown().optional(),
  channel_name: z.string().min(1).max(420).optional(),
  account_name: z.string().min(1).max(420).optional(),
  // The publisher's official details (account level in VEX PRIME); structure checked by official-details.ts.
  official_details: z.unknown().optional(),
  // Standing capacities the participant declares (e.g. on behalf of named principals); checked by standing-capacities.ts.
  capacities: z.unknown().optional(),
}).strict();
export type Launch = z.infer<typeof launchClaims>;
export const commandClaims = z.object({
  handoff_id: handoffIdentifier, aud: z.literal("512-handshake"), iss: z.string().url(),
  iat: z.number().int(), exp: z.number().int(), jti: uuid,
}).strict();
type PrimeVerificationOptions = { key?: string; origin?: string; now?: number };
function verifyPrimeRequest(envelope: string, handoffId: string, requestOrigin: string | undefined,
  options: PrimeVerificationOptions, purpose: "command" | "status") {
  const rawKey = options.key ?? process.env.VEX_PRIME_LAUNCH_PUBLIC_KEY;
  const origin = options.origin ?? process.env.VEX_PRIME_RETURN_ORIGIN;
  if (!rawKey || !origin) throw new DeliveryError(503, `VEX ${purpose} trust is not configured.`);
  try {
    const trusted = new URL(origin);
    if (trusted.protocol !== "https:" || trusted.origin !== origin || requestOrigin !== origin) throw new Error();
    const parts = envelope.split(".");
    if ((purpose === "status" && envelope.length > 8192)
      || parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) throw new Error();
    const [h, p, s] = parts;
    const header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
    const expectedType = purpose === "command" ? "VEX-DELIVERY-COMMAND" : "VEX-HANDOFF-STATUS";
    if (header.alg !== "EdDSA" || header.typ !== expectedType || header.kid !== adoptingPlatform.launchKeyId
      || Object.keys(header).some(k => !["alg", "typ", "kid"].includes(k))) throw new Error();
    if (!verify(null, Buffer.from(`${h}.${p}`), publicKey(rawKey), Buffer.from(s, "base64url"))) throw new Error();
    const claims = commandClaims.parse(JSON.parse(Buffer.from(p, "base64url").toString("utf8")));
    const now = options.now ?? Math.floor(Date.now() / 1000);
    if (claims.handoff_id !== handoffId || claims.iss !== origin || claims.exp <= now
      || claims.exp <= claims.iat || claims.exp > claims.iat + 120 || claims.iat > now + 30) throw new Error();
    return claims;
  } catch (e) {
    if (e instanceof DeliveryError && e.status === 503) throw e;
    throw new DeliveryError(401, purpose === "command"
      ? "Invalid, expired or wrong-handoff VEX delivery command."
      : "Invalid, expired or wrong-handoff VEX status request.");
  }
}
export function verifyDeliveryCommand(envelope: string, handoffId: string, requestOrigin?: string,
  options: PrimeVerificationOptions = {}) {
  return verifyPrimeRequest(envelope, handoffId, requestOrigin, options, "command");
}
export function verifyHandoffStatus(envelope: string, handoffId: string, requestOrigin?: string,
  options: PrimeVerificationOptions = {}) {
  return verifyPrimeRequest(envelope, handoffId, requestOrigin, options, "status");
}
export function verifyLaunch(envelope: string, options: { key?: string; origin?: string; now?: number } = {}): Launch {
  const rawKey = options.key ?? process.env.VEX_PRIME_LAUNCH_PUBLIC_KEY;
  const origin = options.origin ?? process.env.VEX_PRIME_RETURN_ORIGIN;
  if (!rawKey || !origin) throw new DeliveryError(503, "VEX launch trust is not configured.", "HANDSHAKE_PRIME_TRUST_NOT_CONFIGURED");
  try {
    const parts = envelope.split(".");
    if (parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) throw new Error();
    const [h, p, s] = parts;
    const header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
    if (header.alg !== "EdDSA" || header.typ !== "VEX-LAUNCH" || header.kid !== adoptingPlatform.launchKeyId
      || Object.keys(header).some(k => !["alg", "typ", "kid"].includes(k))) throw new Error();
    if (!verify(null, Buffer.from(`${h}.${p}`), publicKey(rawKey), Buffer.from(s, "base64url"))) throw new Error();
    const claims = launchClaims.parse(JSON.parse(Buffer.from(p, "base64url").toString("utf8")));
    const now = options.now ?? Math.floor(Date.now() / 1000);
    if (claims.exp !== claims.iat + 1800 || claims.exp <= now || claims.iat > now + 30) throw new Error();
    const target = new URL(claims.return_destination);
    const trusted = new URL(origin);
    if (target.protocol !== "https:" || target.origin !== trusted.origin || trusted.protocol !== "https:"
      || target.username || target.password || target.search || target.hash
      || target.pathname !== `/api/vex/worksheet/handoffs/${claims.handoff_id}/return`) throw new Error();
    return claims;
  } catch (e) {
    if (e instanceof DeliveryError && e.status === 503) throw e;
    throw new DeliveryError(401, "Invalid, expired or substituted VEX launch.", "HANDSHAKE_LAUNCH_INVALID");
  }
}
export function signingKey(): KeyObject {
  const stored = initializedReturnKey();
  if (stored !== undefined) {
    if (!stored) throw new DeliveryError(503, "Return signing key is not configured.");
    return stored;
  }
  // Existing configured-key behavior for direct module callers. Production
  // bootstrap always initializes the store before importing/starting the app.
  const pem = process.env.HANDSHAKE_RETURN_PRIVATE_KEY;
  if (!pem) throw new DeliveryError(503, "Return signing key is not configured.");
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== "ed25519") throw new DeliveryError(503, "Return signing key must be Ed25519.");
  return key;
}
export function signReturn(raw: string, deliveryId: string, key = signingKey()) {
  return {
    "Content-Type": "application/json",
    "X-VEX-Key-Id": "512-handshake-return-1",
    "X-VEX-Delivery-Id": deliveryId,
    "X-VEX-Signature": sign(null, Buffer.from(raw, "utf8"), key).toString("base64url"),
  };
}
