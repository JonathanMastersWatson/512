import { createPublicKey } from "node:crypto";
import { KERNEL_VERSION, KERNEL_IDENTITY_HASH } from "@workspace/kernel-512";
import { digest, signingKey } from "./handoff-auth";
import { initializedReturnKey } from "./return-key-store";
import { fingerprintWords } from "./fingerprint-words";

/** Public material only. Never derive a public identity from browser-controlled Host headers. */
export function serviceIdentity() {
  const configuredBase = process.env.HANDSHAKE_PUBLIC_BASE_URL;
  let base_url: string | null = null;
  let base_url_state: "configured" | "not_configured" | "invalid" = "not_configured";
  if (configuredBase) {
    try {
      const url = new URL(configuredBase);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
        throw new Error();
      base_url = url.href.replace(/\/$/, "");
      base_url_state = "configured";
    } catch {
      base_url_state = "invalid";
    }
  }
  let key_state: "provisioned" | "not_provisioned" | "invalid" = "not_provisioned";
  let public_key: string | null = null;
  let fingerprint: string | null = null;
  if (initializedReturnKey() || (initializedReturnKey() === undefined && process.env.HANDSHAKE_RETURN_PRIVATE_KEY)) {
    try {
      const jwk = createPublicKey(signingKey()).export({ format: "jwk" });
      if (jwk.crv !== "Ed25519" || !jwk.x) throw new Error();
      public_key = jwk.x;
      fingerprint = digest(Buffer.from(public_key, "base64url")).slice(0, 16);
      key_state = "provisioned";
    } catch {
      // Do not expose parser errors, PEM material, or an unusable public key.
      key_state = "invalid";
    }
  }
  return {
    service_display_name: "512 Handshake", base_url, base_url_state,
    return_key_id: "512-handshake-return-1", key_state, public_key,
    public_key_format: "ed25519-raw-32-base64url",
    fingerprint, fingerprint_words: fingerprint ? fingerprintWords(fingerprint) : null,
    fingerprint_format: "sha256-raw-key-hex-first-16",
    kernel_version: KERNEL_VERSION, kernel_pin: KERNEL_IDENTITY_HASH,
  };
}
