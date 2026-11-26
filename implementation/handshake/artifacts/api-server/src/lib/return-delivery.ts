import type { Artifact } from "./agreement-storage";
import { signReturn, type Receipt } from "./handoff-auth";
import type { KeyObject } from "node:crypto";

export const BACKOFF = [60000, 300000, 900000, 3600000] as const;
/** Complete sets: the current three (pdf, json, vko) or the legacy two (pdf, json) already on record. */
export function completeArtifactSet(artifacts: Artifact[] | undefined): artifacts is Artifact[] {
  if (!artifacts) return false;
  const kinds = artifacts.map(a => a.kind).sort().join(",");
  return kinds === "json,pdf" || kinds === "json,pdf,vko";
}
export function returnBody(delivery_id: string, handoff_id: string, receipt: Receipt, artifacts: Artifact[]) {
  const pdf = artifacts.find(a => a.kind === "pdf")!, json = artifacts.find(a => a.kind === "json")!;
  const vko = artifacts.find(a => a.kind === "vko");
  return JSON.stringify({
    protocol: "vex-handshake-return/1", delivery_id, handoff_id, receipt,
    artifacts: artifacts.map(({ objectPath: _, ...a }) => a),
    manifest: { handoff_id, delivery_id, pdf_sha256: pdf.sha256, pdf_bytes: pdf.bytes, json_sha256: json.sha256, json_bytes: json.bytes,
      ...(vko ? { vko_sha256: vko.sha256, vko_bytes: vko.bytes } : {}) },
  });
}
export type Attempt = { filed: boolean; retryable: boolean; message: string };
export async function deliver(raw: string, destination: string, deliveryId: string, handoffId: string,
  options: { key?: KeyObject; fetcher?: typeof fetch } = {}): Promise<Attempt> {
  const headers = signReturn(raw, deliveryId, options.key);
  let response: Response;
  try {
    response = await (options.fetcher ?? fetch)(destination, {
      method: "POST", headers, body: raw, redirect: "manual", signal: AbortSignal.timeout(20000),
    });
  } catch {
    return { filed: false, retryable: true, message: "Network failure; automatic retry pending." };
  }
  if (response.status === 200) {
    try {
      const ack = await response.json() as { status?: string; handoff_id?: string; delivery_id?: string };
      if (ack.status === "filed" && ack.handoff_id === handoffId && ack.delivery_id === deliveryId
        || ack.status === "already_filed" && (ack.handoff_id === undefined || ack.handoff_id === handoffId)
          && (ack.delivery_id === undefined || ack.delivery_id === deliveryId))
        return { filed: true, retryable: false, message: "Filed in VEX." };
    } catch { /* A malformed success body must never be displayed as filing. */ }
    return { filed: false, retryable: false, message: "Invalid VEX acknowledgment; filing is unconfirmed." };
  }
  const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
  let reason = "";
  if (response.status === 422) {
    try { const body = await response.json() as { reason?: unknown; reason_code?: unknown }; reason = typeof body.reason === "string" ? body.reason : typeof body.reason_code === "string" ? body.reason_code : ""; } catch {}
  }
  return { filed: false, retryable, message: `VEX returned HTTP ${response.status}${reason ? ` (${reason.slice(0, 120)})` : ""}; filing is unconfirmed.` };
}
