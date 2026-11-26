import { createHash } from "node:crypto";

// This is the pre-launch hard-coded registration of the adopting platform.
// The general configuration path returns when a second platform adopts this
// service: change registeredPrimeTrust here to return undefined. The parked
// fetch-and-check path then resumes; no other module needs an unlock change.
export const adoptingPlatform = Object.freeze({
  origin: "https://vex-prime.replit.app",
  publicKey: "JtNkzBaNtTsg8YrPgvU34GOsFkHHpR5l4cIfsHwH-gE",
  launchKeyId: "vex-prime-launch-1",
  fingerprint: "fae468320252f9fd",
});

export type PrimeConfiguration = Partial<Pick<NodeJS.ProcessEnv,
  "VEX_PRIME_URL" | "VEX_PRIME_RETURN_ORIGIN" | "VEX_PRIME_LAUNCH_PUBLIC_KEY">>;
export class PlatformRegistrationConflict extends Error {}

export function registeredPrimeTrust(configuration: PrimeConfiguration):
  { origin: string; key: string } | undefined {
  const origin = configuration.VEX_PRIME_RETURN_ORIGIN;
  const key = configuration.VEX_PRIME_LAUNCH_PUBLIC_KEY;
  if (origin !== undefined && origin !== adoptingPlatform.origin) {
    throw new PlatformRegistrationConflict(
      `VEX_PRIME_RETURN_ORIGIN mismatch: configured "${origin}", registered "${adoptingPlatform.origin}".`);
  }
  if (key !== undefined) {
    const bytes = Buffer.from(key, "base64url");
    if (!/^[A-Za-z0-9_-]{43}$/.test(key) || bytes.length !== 32
      || bytes.toString("base64url") !== key
      || !bytes.equals(Buffer.from(adoptingPlatform.publicKey, "base64url"))) {
      const fingerprint = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
      throw new PlatformRegistrationConflict(
        `VEX_PRIME_LAUNCH_PUBLIC_KEY mismatch: configured fingerprint ${fingerprint}, registered fingerprint ${adoptingPlatform.fingerprint}.`);
    }
  }
  return { origin: adoptingPlatform.origin, key: adoptingPlatform.publicKey };
}
