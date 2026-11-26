import { pool } from "@workspace/db";
import { DeliveryError } from "./handoff-auth";
import { storeArtifact, type Artifact } from "./agreement-storage";
import { composeAgreementVko, COMPOSER_VERSION, VkoCompositionError } from "./agreement-vko";
import type { Snapshot } from "./agreement-documents";

/**
 * SUPPLEMENTARY DELIVERY of a VKO against an already-FILED handoff.
 *
 * Operator ruling (commission of 2026-11-26): the 24-hour-from-bind window governs the ORIGINAL
 * delivery. A supplement to a filed handoff is a distinct lawful act and is not refused by that
 * window. Nothing here re-binds, regenerates or rewrites the filed PDF/JSON, the signed return
 * body, the state, or the original artifact list. The VKO is composed once from the filed binding
 * record, stored once, and recorded under metadata.supplements.
 */
export type Supplement = Artifact & {
  kind: "vko"; delivery: "supplementary"; supplements_delivery_id: string;
  against: { pdf_sha256: string; json_sha256: string }; composer_version: string; content_hash: string;
  supplemented_at: string;
};
type Row = {
  id: string; handoff_id: string | null; record_hash: string | null; state: string;
  metadata: { launch?: unknown; body?: string; artifacts?: Artifact[]; snapshot?: Snapshot; supplements?: Supplement[] };
};

export async function fileSupplementaryVko(row: Row): Promise<Supplement> {
  const existing = row.metadata.supplements?.find(s => s.kind === "vko");
  if (existing) return existing;
  if (row.state !== "filed" || !row.handoff_id || !row.metadata.launch || !row.metadata.body)
    throw new DeliveryError(409, "A supplementary VKO is only issued against a filed VEX handoff.");
  const artifacts = row.metadata.artifacts ?? [];
  const pdf = artifacts.find(a => a.kind === "pdf"), json = artifacts.find(a => a.kind === "json");
  if (artifacts.length !== 2 || !pdf || !json)
    throw new DeliveryError(409, "Supplement applies only to a filing with exactly the PDF and JSON on record.");
  // The hashes carried are those of the documents AS ISSUED: the stored artifacts and the signed manifest must agree.
  let manifest: { pdf_sha256?: string; pdf_bytes?: number; json_sha256?: string; json_bytes?: number };
  try { manifest = JSON.parse(row.metadata.body).manifest ?? {}; } catch { manifest = {}; }
  if (manifest.pdf_sha256 !== pdf.sha256 || manifest.json_sha256 !== json.sha256
    || manifest.pdf_bytes !== pdf.bytes || manifest.json_bytes !== json.bytes)
    throw new DeliveryError(409, "Filed artifacts do not match the signed return manifest; no supplement issued.");
  const snapshot = row.metadata.snapshot;
  if (!snapshot?.record || typeof snapshot.terms?.text !== "string")
    throw new DeliveryError(409, "The filed binding record is not held for this handoff; no supplement can be composed.");
  if (snapshot.record.record_hash !== row.record_hash)
    throw new DeliveryError(409, "Held binding record does not match the filed declaration hash.");
  let composed;
  try {
    composed = await composeAgreementVko({ record: snapshot.record, termsText: snapshot.terms.text,
      issued: { pdf: { sha256: pdf.sha256, bytes: pdf.bytes }, json: { sha256: json.sha256, bytes: json.bytes } } });
  } catch (e) {
    throw new DeliveryError(422, e instanceof VkoCompositionError ? e.message : "VKO composition failed.");
  }
  const stored = await storeArtifact("vko", composed.bytes);
  const supplement: Supplement = { ...stored, kind: "vko", delivery: "supplementary", supplements_delivery_id: row.id,
    against: { pdf_sha256: pdf.sha256, json_sha256: json.sha256 }, composer_version: COMPOSER_VERSION,
    content_hash: composed.content_hash, supplemented_at: new Date().toISOString() };
  // One supplement per filing. State, artifacts, body and every other metadata member are untouched.
  const updated = await pool.query<Row>(`
    UPDATE handshake_deliveries SET metadata = metadata || jsonb_build_object('supplements', $2::jsonb)
    WHERE id=$1 AND state='filed' AND NOT (metadata ? 'supplements') RETURNING *`,
    [row.id, JSON.stringify([supplement])]);
  if (updated.rows[0]) return supplement;
  const winner = (await pool.query<Row>("SELECT * FROM handshake_deliveries WHERE id=$1", [row.id])).rows[0]
    ?.metadata.supplements?.find(s => s.kind === "vko");
  if (!winner) throw new DeliveryError(409, "Supplement could not be recorded.");
  return winner; // A concurrent request recorded first; its identical-content VKO is the one of record.
}
