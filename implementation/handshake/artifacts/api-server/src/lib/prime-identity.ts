import { z } from "zod";
import { digest, DeliveryError, publicKey, verifyLaunch, verifyDeliveryCommand, verifyHandoffStatus } from "./handoff-auth";
import { registeredPrimeTrust, PlatformRegistrationConflict } from "./platform-registration";

type Configuration = Partial<Pick<NodeJS.ProcessEnv,
  "VEX_PRIME_URL" | "VEX_PRIME_RETURN_ORIGIN" | "VEX_PRIME_LAUNCH_PUBLIC_KEY">>;
const identitySchema = z.object({
  origin: z.string().url(),
  launch_key_id: z.literal("vex-prime-launch-1"),
  key_state: z.literal("provisioned"),
  public_key: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  fingerprint: z.string().regex(/^[a-f0-9]{16}$/),
});
const fingerprint = (raw: string) => digest(Buffer.from(raw, "base64url")).slice(0, 16);

/** No cache and no configuration mutation: fresh evidence precedes every verification. */
export async function resolvePrimeTrust(configuration: Configuration = process.env, fetcher: typeof fetch = fetch) {
  const { VEX_PRIME_URL: address, VEX_PRIME_RETURN_ORIGIN: origin,
    VEX_PRIME_LAUNCH_PUBLIC_KEY: key } = configuration;
  if (!address) return { origin, key }; // Preserve the existing pinned-only verifier exactly.
  let base: URL;
  try {
    base = new URL(address);
    if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash)
      throw new Error();
  } catch {
    throw new DeliveryError(503, "VEX_PRIME_URL is malformed; expected an HTTPS base URL.", "HANDSHAKE_PRIME_URL_INVALID");
  }
  const endpoint = `${base.href.replace(/\/+$/, "")}/api/platform/identity`;
  let response: Response;
  try {
    response = await fetcher(endpoint, {
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
    });
    if (!response.ok) throw new Error();
  } catch {
    throw new DeliveryError(503, "VEX PRIME identity is unreachable; platform verification refused.", "HANDSHAKE_PRIME_IDENTITY_UNREACHABLE");
  }
  let identity: z.infer<typeof identitySchema>;
  try {
    // Bound the read; a counterparty must not supply an unbounded identity document.
    if (!response.body) throw new Error();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.length;
        if (bytes > 32768) throw new Error();
        chunks.push(part.value);
      }
    } finally { await reader.cancel(); }
    identity = identitySchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    if (Buffer.from(identity.public_key, "base64url").toString("base64url") !== identity.public_key)
      throw new Error();
    publicKey(identity.public_key);
    const parsed = new URL(identity.origin);
    if (parsed.protocol !== "https:" || parsed.origin !== identity.origin
      || fingerprint(identity.public_key) !== identity.fingerprint) throw new Error();
  } catch {
    throw new DeliveryError(503, "VEX PRIME identity is malformed (including unavailable key or invalid fingerprint); platform verification refused.", "HANDSHAKE_PRIME_IDENTITY_MALFORMED");
  }
  if (origin && identity.origin !== origin)
    throw new DeliveryError(503, `VEX_PRIME_RETURN_ORIGIN mismatch: configured "${origin}", fetched "${identity.origin}".`, "HANDSHAKE_PRIME_IDENTITY_MISMATCH");
  if (key && !Buffer.from(key, "base64url").equals(Buffer.from(identity.public_key, "base64url")))
    throw new DeliveryError(503, `VEX_PRIME_LAUNCH_PUBLIC_KEY mismatch: configured fingerprint ${fingerprint(key)}, fetched fingerprint ${fingerprint(identity.public_key)}.`, "HANDSHAKE_PRIME_IDENTITY_MISMATCH");
  // With address-only configuration, the page cannot nominate a different origin.
  if (identity.origin !== base.origin)
    throw new DeliveryError(503, `VEX_PRIME_URL origin mismatch: configured "${base.origin}", fetched "${identity.origin}".`, "HANDSHAKE_PRIME_IDENTITY_MISMATCH");
  return { origin: origin || identity.origin, key: key || identity.public_key };
}

/** Pre-launch registration wins; the original fetch-and-check stays parked, not deleted. */
export async function resolveVerificationTrust(configuration: Configuration = process.env, fetcher: typeof fetch = fetch) {
  try {
    return registeredPrimeTrust(configuration) ?? await resolvePrimeTrust(configuration, fetcher);
  } catch (error) {
    if (error instanceof PlatformRegistrationConflict) throw new DeliveryError(503, error.message, "HANDSHAKE_PRIME_REGISTRATION_MISMATCH");
    throw error;
  }
}

export async function verifyLaunchWithIdentity(envelope: string) {
  return verifyLaunch(envelope, await resolveVerificationTrust());
}
export async function verifyDeliveryCommandWithIdentity(envelope: string, handoff: string, origin?: string) {
  return verifyDeliveryCommand(envelope, handoff, origin, await resolveVerificationTrust());
}
export async function verifyHandoffStatusWithIdentity(envelope: string, handoff: string, origin?: string) {
  return verifyHandoffStatus(envelope, handoff, origin, await resolveVerificationTrust());
}
