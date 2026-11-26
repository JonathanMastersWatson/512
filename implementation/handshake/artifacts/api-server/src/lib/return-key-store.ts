import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, type KeyObject } from "node:crypto";
import { pool } from "@workspace/db";

const KEY_ID = "512-handshake-return-1";
type StoredRow = { private_key_pem: string; public_key: string; fingerprint: string };
type Loaded = { key: KeyObject; publicKey: string; fingerprint: string };
let loaded: Loaded | null | undefined;

function decode(pem: string): Loaded {
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error();
  const publicKey = createPublicKey(key).export({ format: "jwk" }).x!;
  const fingerprint = createHash("sha256").update(Buffer.from(publicKey, "base64url")).digest("hex").slice(0, 16);
  return { key, publicKey, fingerprint };
}

/** Internal only; no private material returned from initialization. No startup DDL. */
export async function initializeReturnKey() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize across processes, including the no-row case. Only one generates.
    await client.query("SELECT pg_advisory_xact_lock(512, 131)");
    const result = await client.query<StoredRow>(
      "SELECT private_key_pem, public_key, fingerprint FROM handshake_return_keys WHERE key_id=$1", [KEY_ID]);
    let next: Loaded | null;
    let outcome: "already_provisioned" | "provisioned_now" | "not_armed";
    if (result.rows[0]) {
      const row = result.rows[0];
      next = decode(row.private_key_pem);
      if (next.publicKey !== row.public_key || next.fingerprint !== row.fingerprint) throw new Error();
      // Never replace a stored key, including if a legacy configured key disagrees.
      if (process.env.HANDSHAKE_RETURN_PRIVATE_KEY
        && decode(process.env.HANDSHAKE_RETURN_PRIVATE_KEY).publicKey !== next.publicKey) throw new Error();
      outcome = "already_provisioned";
    } else if (process.env.HANDSHAKE_RETURN_PRIVATE_KEY) {
      // Preserve a pre-existing configured persistent key; arming never replaces it.
      next = decode(process.env.HANDSHAKE_RETURN_PRIVATE_KEY);
      outcome = "already_provisioned";
    } else if (process.env.HANDSHAKE_PROVISION_RETURN_KEY === undefined
      || process.env.HANDSHAKE_PROVISION_RETURN_KEY === "arm") {
      const pair = generateKeyPairSync("ed25519");
      const pem = pair.privateKey.export({ format: "pem", type: "pkcs8" }).toString();
      next = decode(pem);
      await client.query(
        "INSERT INTO handshake_return_keys (key_id,private_key_pem,public_key,fingerprint) VALUES ($1,$2,$3,$4)",
        [KEY_ID, pem, next.publicKey, next.fingerprint]);
      outcome = "provisioned_now";
    } else {
      next = null;
      outcome = "not_armed";
    }
    await client.query("COMMIT");
    loaded = next; // Do not expose a key before durable commit.
    return { outcome, message: outcome === "already_provisioned"
      ? "Return key already provisioned; startup provisioning is inert."
      : outcome === "provisioned_now" ? "Return key provisioned and stored."
      : "Return key not provisioned; startup provisioning is not armed." };
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    // PostgreSQL/crypto errors can contain input detail: never propagate them.
    throw new Error("Return key initialization failed; no replacement or fallback key was activated.");
  } finally {
    client.release();
  }
}

/** undefined means bootstrap has not run (direct module tests/legacy callers). */
export function initializedReturnKey(): KeyObject | null | undefined {
  return loaded === undefined ? undefined : loaded?.key ?? null;
}
