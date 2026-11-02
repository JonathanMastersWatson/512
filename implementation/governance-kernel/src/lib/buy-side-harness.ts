import type {
  BuySideCredential,
  BuySideHarnessPackage,
  BuySideHarnessPolicy,
} from "../components/buy-side-go-out";

export const DEFAULT_BUY_SIDE_POLICY: BuySideHarnessPolicy = {
  saddlebagAmount: "",
  perObjectPriceLimit: "",
  perTaskCap: "",
  dailyCap: "",
  escalationThresholdAmount: "",
  saddlebagExpiry: "",
  currency: "CAD",
};

export type BuySideProposalAdmission =
  | { allowed: true }
  | {
      allowed: false;
      reasonCode:
        | "BUY_SIDE_CREDENTIAL_REQUIRED"
        | "CONSENT_WITHDRAWN"
        | "BUY_SIDE_DECLARATION_REQUIRED"
        | "BUY_SIDE_CREDENTIAL_MISMATCH";
      message: string;
    };

export function authorizeBuySideProposal(input: {
  isBuySide: boolean;
  credential: BuySideCredential | null;
  boundDeclarationHash: string | null;
}): BuySideProposalAdmission {
  if (!input.isBuySide) return { allowed: true };
  if (!input.credential) {
    return {
      allowed: false,
      reasonCode: "BUY_SIDE_CREDENTIAL_REQUIRED",
      message:
        "Issue a workflow credential bound to this declaration before submitting a buy-side proposal.",
    };
  }
  if (input.credential.revoked) {
    return {
      allowed: false,
      reasonCode: "CONSENT_WITHDRAWN",
      message:
        "This workflow credential has been revoked. New proposals are blocked; previously completed actions and receipts remain verifiable.",
    };
  }
  if (!input.boundDeclarationHash) {
    return {
      allowed: false,
      reasonCode: "BUY_SIDE_DECLARATION_REQUIRED",
      message:
        "Bind a declaration before submitting a buy-side proposal.",
    };
  }
  if (input.credential.declarationHash !== input.boundDeclarationHash) {
    return {
      allowed: false,
      reasonCode: "BUY_SIDE_CREDENTIAL_MISMATCH",
      message:
        "The workflow credential is bound to a different declaration. Issue a credential for the current declaration before submitting a proposal.",
    };
  }
  return { allowed: true };
}

export function canonicalize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function hashPolicy(
  policy: BuySideHarnessPolicy,
): Promise<string> {
  return sha256Hex(canonicalize(policy));
}

export function buildHarnessPackage(input: {
  declarationHash: string;
  kernelChecksum: string;
  policyHash: string;
  policyValues: BuySideHarnessPolicy;
  credential: BuySideCredential;
  profileId: string;
  packId: string;
}): BuySideHarnessPackage {
  return {
    declarationHash: input.declarationHash,
    kernelChecksum: input.kernelChecksum,
    policyHash: input.policyHash,
    policyValues: { ...input.policyValues },
    credentialId: input.credential.credentialId,
    publicKeyFingerprint: input.credential.publicKeyFingerprint,
    revocationId: input.credential.revocationId,
    side: "buy",
    profileId: input.profileId,
    packId: input.packId,
  };
}

export async function verifyHarnessPackage(
  packageData: BuySideHarnessPackage,
  expectedPolicyHash: string,
  expectedPackageHash: string,
): Promise<boolean> {
  const [policyHash, packageHash] = await Promise.all([
    hashPolicy(packageData.policyValues),
    sha256Hex(canonicalize(packageData)),
  ]);
  return (
    policyHash === expectedPolicyHash &&
    packageData.policyHash === expectedPolicyHash &&
    packageHash === expectedPackageHash
  );
}

function isBuySideHarnessPackage(
  value: unknown,
): value is BuySideHarnessPackage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  const policyValues = candidate.policyValues;
  if (!policyValues || typeof policyValues !== "object" || Array.isArray(policyValues)) {
    return false;
  }

  const policy = policyValues as Record<string, unknown>;
  return (
    [
      "declarationHash",
      "kernelChecksum",
      "policyHash",
      "credentialId",
      "publicKeyFingerprint",
      "revocationId",
      "profileId",
      "packId",
    ].every((key) => typeof candidate[key] === "string") &&
    candidate.side === "buy" &&
    [
      "saddlebagAmount",
      "perObjectPriceLimit",
      "perTaskCap",
      "dailyCap",
      "escalationThresholdAmount",
      "saddlebagExpiry",
      "currency",
    ].every((key) => typeof policy[key] === "string")
  );
}

export async function verifyDownloadedHarnessPackage(
  candidate: unknown,
  expectedPackage: BuySideHarnessPackage,
): Promise<"MATCH" | "MISMATCH" | "INVALID"> {
  if (!isBuySideHarnessPackage(candidate)) return "INVALID";

  const expectedPackageHash = await sha256Hex(canonicalize(expectedPackage));
  const matchesExpectedContents =
    canonicalize(candidate) === canonicalize(expectedPackage);
  const passesIntegrityChecks = await verifyHarnessPackage(
    candidate,
    expectedPackage.policyHash,
    expectedPackageHash,
  );

  return matchesExpectedContents && passesIntegrityChecks ? "MATCH" : "MISMATCH";
}

export function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function issueLocalCredential(
  declarationHash: string,
): Promise<BuySideCredential> {
  if (!globalThis.crypto?.subtle || !globalThis.crypto.randomUUID) {
    throw new Error("This browser does not provide the cryptography required for local credential issuance.");
  }

  const credentialId = `cred_${crypto.randomUUID()}`;
  const revocationId = `revoke_${crypto.randomUUID()}`;
  const keyPair = (await crypto.subtle.generateKey(
    { name: "Ed25519" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const [privateKey, publicKey] = await Promise.all([
    crypto.subtle.exportKey("jwk", keyPair.privateKey),
    crypto.subtle.exportKey("jwk", keyPair.publicKey),
  ]);
  const publicKeyFingerprint = await sha256Hex(canonicalize(publicKey));

  // The private key exists only in this stack frame and the one-time download.
  downloadJson(`${credentialId}-private-key.json`, {
    algorithm: "Ed25519",
    credentialId,
    declarationHash,
    privateKey,
    publicKey,
  });

  return {
    credentialId,
    publicKeyFingerprint,
    declarationHash,
    expiry: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    revocationId,
    revoked: false,
  };
}
