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

// The second deployment and the declared slots 3–10 live in deployment-registry.ts
// (see its notes); this module re-exports them and assembles the ten slots.
import { secondPlatform, laterSlots, type DeploymentSlot } from "./deployment-registry";
export { secondPlatform, laterSlots, type DeploymentSlot };

export const deploymentRegistry: readonly DeploymentSlot[] = Object.freeze([
  Object.freeze({ slot: 1, state: "provisioned" as const, ...adoptingPlatform }),
  ...laterSlots,
]);

export const adoptingPlatforms = Object.freeze(
  deploymentRegistry
    .filter((s): s is Extract<DeploymentSlot, { state: "provisioned" }> => s.state === "provisioned")
    .map(s => Object.freeze({
      origin: s.origin, publicKey: s.publicKey,
      launchKeyId: s.launchKeyId, fingerprint: s.fingerprint,
    })));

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

/** Every registered deployment's trust, first deployment first. A configured
 * origin or key is accepted when it belongs to any registered deployment and
 * refused — naming the configured value and the whole registered set — when
 * it belongs to none. */
export function registeredPrimeTrusts(configuration: PrimeConfiguration):
  { origin: string; key: string }[] | undefined {
  const origin = configuration.VEX_PRIME_RETURN_ORIGIN;
  const key = configuration.VEX_PRIME_LAUNCH_PUBLIC_KEY;
  if (origin !== undefined && !adoptingPlatforms.some(p => p.origin === origin)) {
    throw new PlatformRegistrationConflict(
      `VEX_PRIME_RETURN_ORIGIN mismatch: configured "${origin}", registered "${adoptingPlatforms.map(p => p.origin).join('", "')}".`);
  }
  if (key !== undefined) {
    const bytes = Buffer.from(key, "base64url");
    if (!/^[A-Za-z0-9_-]{43}$/.test(key) || bytes.length !== 32
      || bytes.toString("base64url") !== key
      || !adoptingPlatforms.some(p => bytes.equals(Buffer.from(p.publicKey, "base64url")))) {
      const fingerprint = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
      throw new PlatformRegistrationConflict(
        `VEX_PRIME_LAUNCH_PUBLIC_KEY mismatch: configured fingerprint ${fingerprint}, registered fingerprints ${adoptingPlatforms.map(p => p.fingerprint).join(", ")}.`);
    }
  }
  return adoptingPlatforms.map(p => ({ origin: p.origin, key: p.publicKey }));
}
