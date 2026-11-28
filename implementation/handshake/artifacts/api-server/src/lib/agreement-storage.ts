import { Storage } from "@google-cloud/storage";
import { randomUUID } from "node:crypto";
import { digest, DeliveryError } from "./handoff-auth";

// Replit sidecar authentication; no service-account credential enters code.
const endpoint = "http://127.0.0.1:1106";
const client = new Storage({
  credentials: {
    audience: "replit", subject_token_type: "access_token",
    token_url: `${endpoint}/token`, type: "external_account",
    credential_source: { url: `${endpoint}/credential`, format: { type: "json", subject_token_field_name: "access_token" } },
    universe_domain: "googleapis.com",
  }, projectId: "",
});
export type ArtifactKind = "pdf" | "json" | "vko";
export const ARTIFACT_CONTENT_TYPES: Readonly<Record<ArtifactKind, string>> = Object.freeze({
  pdf: "application/pdf", json: "application/json",
  // The VKO is a Schema PRIME JSON object; its kind, not its media type, distinguishes it.
  vko: "application/json",
});
export type Artifact = { kind: ArtifactKind; artifact_id: string; sha256: string; bytes: number; content_type: string; objectPath: string };
const STORAGE_NOT_CONFIGURED = "The 512 service's private storage location (PRIVATE_OBJECT_DIR) is not set to /<bucket>/<folder>; nothing was stored.";
function file(path: string) {
  const match = /^\/([^/]+)\/(.+)$/.exec(path);
  if (!match) throw new DeliveryError(503, STORAGE_NOT_CONFIGURED, "HANDSHAKE_PRIVATE_STORAGE_NOT_CONFIGURED");
  return client.bucket(match[1]).file(match[2]);
}
/** New objects are written only under a configured /<bucket>[/<folder>]; an absent value must not become a bucket name. */
function privateObjectPath(suffix: string) {
  const dir = process.env.PRIVATE_OBJECT_DIR?.replace(/\/+$/, "") ?? "";
  if (!/^\/[^/]+(\/[^/]+)*$/.test(dir))
    throw new DeliveryError(503, STORAGE_NOT_CONFIGURED, "HANDSHAKE_PRIVATE_STORAGE_NOT_CONFIGURED");
  return `${dir}/${suffix}`;
}
export async function storeArtifact(kind: ArtifactKind, bytes: Buffer): Promise<Artifact> {
  const artifact_id = randomUUID();
  const objectPath = privateObjectPath(`agreements/${artifact_id}`);
  const content_type = ARTIFACT_CONTENT_TYPES[kind];
  if (!content_type) throw new DeliveryError(500, "Unknown artifact kind.");
  await file(objectPath).save(bytes, {
    resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
    metadata: { contentType: content_type, cacheControl: "private, no-store" },
  });
  return { kind, artifact_id, sha256: digest(bytes), bytes: bytes.length, content_type, objectPath };
}
export async function readArtifact(a: Artifact): Promise<Buffer> {
  const [bytes] = await file(a.objectPath).download();
  if (bytes.length !== a.bytes || digest(bytes) !== a.sha256)
    throw new DeliveryError(409, "Stored artifact integrity failed.");
  return bytes;
}
export type StoredTerms = { terms_id: string; objectPath: string; sha256: string; bytes: number };
export async function storeGeneratedTerms(terms_id: string, bytes: Buffer): Promise<StoredTerms> {
  const objectPath = privateObjectPath(`terms/${terms_id}`);
  await file(objectPath).save(bytes, {
    resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
    metadata: { contentType: "text/plain; charset=utf-8", cacheControl: "private, no-store" },
  });
  return { terms_id, objectPath, sha256: digest(bytes), bytes: bytes.length };
}
export async function readGeneratedTerms(terms: StoredTerms): Promise<Buffer> {
  const [bytes] = await file(terms.objectPath).download();
  if (bytes.length !== terms.bytes || digest(bytes) !== terms.sha256)
    throw new DeliveryError(409, "Stored generated terms integrity failed.");
  return bytes;
}
export async function discardUnboundGeneratedTerms(terms: StoredTerms) {
  await file(terms.objectPath).delete({ ignoreNotFound: true });
}
