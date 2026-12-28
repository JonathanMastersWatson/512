// PRIME'S SECOND DEPLOYMENT (27 Dec 2026): the same platform runs from a
// second deployment — the Foundry twin — with its own launch key and its
// own origin. A launch key is provisioned once per deployment and cannot
// be replaced, so the second deployment is registered beside the first;
// neither entry moves. Verification accepts a launch from any registered
// deployment and refuses every key and origin outside this set.
export const secondPlatform = Object.freeze({
  origin: "https://d17nc5i4nteyhk.cloudfront.net",
  publicKey: "zkVMUhtDl8aBGcUXWHT8wEStMRp0-JfXdWMo6atTyiY",
  launchKeyId: "vex-prime-launch-1",
  fingerprint: "12994b4ceefea2a4",
});

// THE TEN CERTIFICATES (operator's shape, 27 Dec 2026): the registry holds
// ten slots, one for each of ten VEX PRIME deployments, so a later
// deployment fills a declared slot and never needs this mechanism changed
// again. Slots 1–2 stand provisioned (the first deployment, registered in
// platform-registration.ts, and the second above). Slots 3–10 stand
// DECLARED — named, empty, and verifying nothing: a declared slot carries
// no key and no origin until its deployment stands up and provisions its
// own launch key, whose public half then fills the slot. An unprovisioned
// slot accepts nothing, exactly like an unregistered one.
//
// This module holds every slot after the first and imports nothing from
// platform-registration.ts, which re-exports it; the verifiers read the
// first deployment's trust only through registeredPrimeTrust there.
export type DeploymentSlot =
  | { slot: number; state: "provisioned"; origin: string; publicKey: string; launchKeyId: string; fingerprint: string }
  | { slot: number; state: "declared"; origin: null; publicKey: null; launchKeyId: string; fingerprint: null };

export const laterSlots: readonly DeploymentSlot[] = Object.freeze([
  Object.freeze({ slot: 2, state: "provisioned" as const, ...secondPlatform }),
  ...Array.from({ length: 8 }, (_, i) => Object.freeze({
    slot: i + 3, state: "declared" as const, origin: null, publicKey: null,
    launchKeyId: "vex-prime-launch-1", fingerprint: null,
  })),
]);

/** The trusts of every provisioned slot after the first, in slot order. */
export const laterDeploymentTrusts: readonly { origin: string; key: string }[] = Object.freeze(
  laterSlots
    .filter((s): s is Extract<DeploymentSlot, { state: "provisioned" }> => s.state === "provisioned")
    .map(s => Object.freeze({ origin: s.origin, key: s.publicKey })));
