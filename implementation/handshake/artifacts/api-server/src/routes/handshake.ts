import { Router, type IRouter, type Request } from "express";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { RegisterHandshakeLaunchBody, CompleteHandshakeBody, CommandHandshakeDeliveryBody, GetHandshakeHandoffStatusResponse, GetHandshakeIdentityResponse } from "@workspace/api-zod";
import { digest, DeliveryError, uuid, handoffIdentifier, type Launch } from "../lib/handoff-auth";
import { verifyLaunchWithIdentity as verifyLaunch, verifyDeliveryCommandWithIdentity as verifyDeliveryCommand,
  verifyHandoffStatusWithIdentity as verifyHandoffStatus } from "../lib/prime-identity";
import { validateSnapshot, type Snapshot } from "../lib/agreement-documents";
import { generateBindArtifacts } from "../lib/agreement-vko";
import { fileSupplementaryVko, type Supplement } from "../lib/vko-supplement";
import { readArtifact, storeArtifact, readGeneratedTerms, type StoredTerms, type Artifact } from "../lib/agreement-storage";
import { returnBody, deliver, BACKOFF, completeArtifactSet } from "../lib/return-delivery";
import { logger } from "../lib/logger";
import { serviceIdentity } from "../lib/service-identity";
import { renderIdentityPage } from "../lib/identity-page";
import { ReceiveHandshakeLaunchBody, ResolveHandshakeLaunchBody, ResolveHandshakeLaunchResponse,
  ReceiveHandshakeLaunchResponse } from "@workspace/api-zod";
import { receiveLaunch, resolveLaunch, validateCarriedAnswers } from "../lib/launch-receipt";

type Metadata = {
  launch?: Launch; launchEnvelope?: string; artifacts?: Artifact[]; body?: string; boundAt?: string;
  message?: string; attempts?: number; signatureVerified?: boolean;
  deliveryCommand?: { jti: string; accepted_at: string };
  snapshot?: Snapshot; supplements?: Supplement[];
};
type Row = {
  id: string; handoff_id: string | null; launch_jti: string | null;
  record_hash: string | null; access_hash: string; state: string; metadata: Metadata;
  next_attempt: Date | null; lease_until: Date | null;
};
const router: IRouter = Router();
router.get("/handshake/terms/:terms_id", async (req, res): Promise<void> => {
  const termsId = uuid.parse(req.params.terms_id);
  const result = await pool.query<{ record_hash: string | null; metadata: { generatedTerms: StoredTerms } }>(
    "SELECT record_hash,metadata FROM handshake_deliveries WHERE metadata->'generatedTerms'->>'terms_id'=$1", [termsId]);
  const terms = result.rows[0]?.metadata.generatedTerms;
  if (!terms) throw new DeliveryError(404, "Generated terms not found.");
  const bytes = await readGeneratedTerms(terms);
  res.set({ "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff",
    "Cache-Control": result.rows[0].record_hash ? "public, max-age=31536000, immutable" : "no-store" }).send(bytes);
});
router.get("/handshake/identity", (req, res): void => {
  res.setHeader("Cache-Control", "no-store");
  res.vary("Accept");
  const identity = serviceIdentity();
  if (req.accepts(["json", "html"]) === "html") {
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.type("html").send(renderIdentityPage(identity));
  } else {
    res.json(GetHandshakeIdentityResponse.parse(identity));
  }
});
const tokenHash = (token: string) => digest(token);
function auth(req: Request, row: Row) {
  const token = req.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  if (tokenHash(token) !== row.access_hash) throw new DeliveryError(401, "Invalid delivery capability.");
}
function withinWindow(row: Row) {
  if (!row.record_hash) throw new DeliveryError(409, "Handoff is not bound yet.");
  if (!row.metadata.boundAt) throw new DeliveryError(409, "Bound handoff timestamp is unavailable.");
  if (Date.now() - Date.parse(row.metadata.boundAt) >= 86400000)
    throw new DeliveryError(410, "The 24-hour delivery window has expired.");
}
function status(row: Row) {
  // Older uncommanded outbox entries must also hold, without rewriting any record.
  const held = row.handoff_id && completeArtifactSet(row.metadata.artifacts)
    && !row.metadata.deliveryCommand && row.state !== "filed";
  return {
    delivery_id: row.id, handoff_id: row.handoff_id, state: held ? "awaiting_delivery_command" : row.state,
    message: held ? "Documents stored; awaiting delivery command from PRIME. Not filed in VEX."
      : row.metadata.message ?? (row.handoff_id ? "Verified VEX launch; awaiting bind." : "Standalone: stored locally, not filed in VEX."),
    next_attempt: held ? null : row.next_attempt?.toISOString() ?? null,
    artifacts: (row.metadata.artifacts ?? []).map(({ objectPath: _, ...a }) => a),
  };
}
async function rowBy(id: string) {
  const result = await pool.query<Row>("SELECT * FROM handshake_deliveries WHERE id=$1", [uuid.parse(id)]);
  if (!result.rows[0]) throw new DeliveryError(404, "Delivery not found.");
  return result.rows[0];
}

router.post("/handshake/handoffs/:handoff_id/launch", async (req, res): Promise<void> => {
  const input = ReceiveHandshakeLaunchBody.parse(req.body);
  res.status(202).set("Cache-Control", "no-store").json(ReceiveHandshakeLaunchResponse.parse(
    await receiveLaunch(handoffIdentifier.parse(req.params.handoff_id), input.launch_envelope)));
});
router.post("/handshake/handoffs/:handoff_id/pickup", async (req, res): Promise<void> => {
  const input = ResolveHandshakeLaunchBody.parse(req.body);
  res.set("Cache-Control", "no-store").json(ResolveHandshakeLaunchResponse.parse(
    await resolveLaunch(handoffIdentifier.parse(req.params.handoff_id), input.pickup_token)));
});

router.post("/handshake/launch", async (req, res): Promise<void> => {
  const input = RegisterHandshakeLaunchBody.parse(req.body);
  const launch = await verifyLaunch(input.launch_envelope);
  validateCarriedAnswers(launch.answers ?? {});
  const hash = tokenHash(input.access_token);
  const result = await pool.query<Row>(`
    INSERT INTO handshake_deliveries (id,handoff_id,launch_jti,access_hash,state,metadata)
    VALUES ($1,$2,$3,$4,'launched',$5) ON CONFLICT DO NOTHING RETURNING *`,
    [randomUUID(), launch.handoff_id, launch.jti, hash, { launch }]);
  const row = result.rows[0] ?? (await pool.query<Row>("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [launch.handoff_id])).rows[0];
  if (!row || row.access_hash !== hash || row.launch_jti !== launch.jti
    || row.metadata.launch?.return_destination !== launch.return_destination)
    throw new DeliveryError(409, "Launch replay or conflicting handoff.");
  res.json(status(row));
});

router.post("/handshake/completions", async (req, res): Promise<void> => {
  const input = CompleteHandshakeBody.parse(req.body);
  const snapshot = input.snapshot as unknown as Snapshot;
  // Validate before reserving any hash. Client-provided check results are never trusted.
  await validateSnapshot(snapshot);
  const hash = tokenHash(input.access_token);
  let row: Row;
  if (input.handoff_id) {
    const found = (await pool.query<Row>("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [input.handoff_id])).rows[0];
    if (!found?.metadata.launch || found.access_hash !== hash || input.launch_envelope)
      throw new DeliveryError(401, "Completion capability does not match this launch.");
    if (!found.metadata.launchEnvelope) throw new DeliveryError(401, "Verified launch is unavailable.");
    await verifyLaunch(found.metadata.launchEnvelope);
    if (Date.parse(snapshot.record.bound_at) < found.metadata.launch.iat * 1000 - 30000)
      throw new DeliveryError(422, "Bind predates this launch.");
    row = found;
    if (row.record_hash && row.record_hash !== snapshot.record.record_hash)
      throw new DeliveryError(409, "A different result cannot overwrite this handoff.");
  } else if (input.launch_envelope) {
    const launch = await verifyLaunch(input.launch_envelope);
    const found = (await pool.query<Row>("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [launch.handoff_id])).rows[0];
    if (!found || found.access_hash !== hash || found.launch_jti !== launch.jti
      || found.metadata.launch?.return_destination !== launch.return_destination)
      throw new DeliveryError(401, "Completion does not belong to a verified launch.");
    // A signed launch cannot authorize an older bind copied in from elsewhere.
    if (Date.parse(snapshot.record.bound_at) < launch.iat * 1000 - 30000)
      throw new DeliveryError(422, "Bind predates this launch.");
    if (found.record_hash && found.record_hash !== snapshot.record.record_hash)
      throw new DeliveryError(409, "A different result cannot overwrite this handoff.");
    row = found;
  } else {
    const inserted = await pool.query<Row>(`
      INSERT INTO handshake_deliveries (id,record_hash,access_hash,state,metadata)
      VALUES ($1,$2,$3,'launched','{}') ON CONFLICT DO NOTHING RETURNING *`,
      [randomUUID(), snapshot.record.record_hash, hash]);
    row = inserted.rows[0] ?? (await pool.query<Row>("SELECT * FROM handshake_deliveries WHERE record_hash=$1", [snapshot.record.record_hash])).rows[0];
    if (!row || row.access_hash !== hash || row.handoff_id) throw new DeliveryError(409, "Completion conflict.");
  }
  if (completeArtifactSet(row.metadata.artifacts)) { res.json(status(row)); return; }
  // One generator per row. A lost worker lease can be recovered without touching a stored artifact pair.
  const claimed = await pool.query<Row>(`
    UPDATE handshake_deliveries SET record_hash=$2,state='generating',lease_until=now()+interval '3 minutes',
      metadata=metadata || $3::jsonb
    WHERE id=$1 AND (lease_until IS NULL OR lease_until<now()) RETURNING *`,
    [row.id, snapshot.record.record_hash, JSON.stringify({ boundAt: snapshot.record.bound_at })]);
  if (!claimed.rowCount) { res.json(status(await rowBy(row.id))); return; }
  try {
    // Three renderings of the one record, generated once and held together: PDF, JSON, VKO.
    const documents = await generateBindArtifacts(snapshot);
    const artifacts = [
      await storeArtifact("pdf", documents.pdf),
      await storeArtifact("json", documents.json),
      await storeArtifact("vko", documents.vko),
    ];
    const metadata: Metadata = {
      ...row.metadata, artifacts, boundAt: snapshot.record.bound_at, attempts: 0,
      message: row.handoff_id ? "Documents stored; awaiting delivery command from PRIME. Not filed in VEX." : "Standalone: documents stored; not filed in VEX.",
      ...(row.handoff_id ? { body: returnBody(row.id, row.handoff_id, documents.receipt, artifacts) } : {}),
    };
    await pool.query(`UPDATE handshake_deliveries SET metadata=$2,state=$3,next_attempt=$4,lease_until=NULL WHERE id=$1`,
      [row.id, metadata, row.handoff_id ? "awaiting_delivery_command" : "local", null]);
  } catch (e) {
    const message = e instanceof DeliveryError ? e.message : "Artifact generation/storage failed; no return was sent.";
    await pool.query(`UPDATE handshake_deliveries SET state='blocked',metadata=$2,lease_until=NULL WHERE id=$1`,
      [row.id, { ...row.metadata, boundAt: snapshot.record.bound_at, message }]);
  }
  res.json(status(await rowBy(row.id)));
});

router.get("/handshake/deliveries/:id", async (req, res): Promise<void> => {
  const row = await rowBy(String(req.params.id)); auth(req, row); res.set("Cache-Control", "no-store").json(status(row));
});
router.get("/handshake/handoffs/:handoff_id/status", async (req, res): Promise<void> => {
  const handoffId = handoffIdentifier.parse(req.params.handoff_id);
  await verifyHandoffStatus(req.get("X-VEX-Status-Envelope") ?? "", handoffId, req.get("Origin"));
  // Deliberately SELECT only: no replay reservation, lease, send, or window transition.
  const row = (await pool.query<Row>("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [handoffId])).rows[0];
  if (!row) throw new DeliveryError(404, "Status handoff not found.");
  const current = status(row);
  res.set("Cache-Control", "no-store").json(GetHandshakeHandoffStatusResponse.parse({
    handoff_id: handoffId, state: current.state, bound: Boolean(row.record_hash),
    bound_at: row.metadata.boundAt ?? null, artifacts: current.artifacts, message: current.message,
  }));
});
router.post("/handshake/handoffs/:handoff_id/delivery-command", async (req, res): Promise<void> => {
  try {
    const handoffId = handoffIdentifier.parse(req.params.handoff_id);
    const input = CommandHandshakeDeliveryBody.parse(req.body);
    const command = await verifyDeliveryCommand(input.command_envelope, handoffId, req.get("Origin"));
    const found = (await pool.query<Row>("SELECT * FROM handshake_deliveries WHERE handoff_id=$1", [handoffId])).rows[0];
    if (!found) throw new DeliveryError(404, "Command handoff not found.");
    withinWindow(found);
    if (!found.metadata.launch || !completeArtifactSet(found.metadata.artifacts) || !found.metadata.body)
      throw new DeliveryError(409, "Command requires a verified bound handoff with stored documents.");
    // Atomic one-shot transition: concurrent commands cannot both authorize sends.
    // No launch-expiry check here: a fresh signed command may arrive after launch expiry.
    const accepted = await pool.query<Row>(`
      UPDATE handshake_deliveries SET state='pending',next_attempt=now(),lease_until=NULL,
        metadata=metadata || $2::jsonb
      WHERE id=$1 AND state IN ('awaiting_delivery_command','pending','failed')
        AND NOT (metadata ? 'deliveryCommand') RETURNING *`,
      [found.id, JSON.stringify({ deliveryCommand: { jti: command.jti, accepted_at: new Date().toISOString() },
        attempts: 0, message: "PRIME delivery command accepted; return pending. Filing unconfirmed." })]);
    if (!accepted.rows[0]) throw new DeliveryError(409, "Delivery command replay, already commanded or already filed.");
    req.log.info({ event: "delivery_command_accepted", handoff_id: handoffId, command_id: command.jti,
      delivery_id: found.id }, "PRIME delivery command accepted.");
    res.status(202).json(status(accepted.rows[0]));
  } catch (e) {
    const code = e instanceof DeliveryError ? e.status : (e as { name?: string })?.name === "ZodError" ? 400 : 500;
    req.log.warn({ event: "delivery_command_declined", status: code,
      reason: e instanceof DeliveryError ? e.message : code === 400 ? "Malformed command." : "Command processing failed." },
    "PRIME delivery command declined.");
    throw e;
  }
});
router.post("/handshake/deliveries/:id/retry", async (req, res): Promise<void> => {
  const row = await rowBy(String(req.params.id)); auth(req, row); withinWindow(row);
  if (row.handoff_id && row.state !== "filed" && !row.metadata.deliveryCommand)
    throw new DeliveryError(409, "Awaiting PRIME's signed delivery command; browser retry cannot authorize delivery.");
  if (row.state !== "filed" && row.handoff_id && completeArtifactSet(row.metadata.artifacts)) {
    await pool.query(`UPDATE handshake_deliveries SET state='pending',next_attempt=now(),metadata=$2
      WHERE id=$1 AND state<>'filed' AND metadata ? 'deliveryCommand' AND (lease_until IS NULL OR lease_until<now())`,
      [row.id, { ...row.metadata, attempts: 0, message: "Manual retry queued." }]);
  }
  res.json(status(await rowBy(row.id)));
});
router.get("/handshake/deliveries/:id/artifacts/:kind", async (req, res): Promise<void> => {
  const row = await rowBy(String(req.params.id)); auth(req, row);
  const artifact = row.metadata.artifacts?.find(a => a.kind === req.params.kind);
  if (!artifact) throw new DeliveryError(404, "Stored artifact not found.");
  res.set({ "Content-Type": artifact.content_type, "Cache-Control": "private, no-store",
    "Content-Disposition": `attachment; filename="512-agreement-${row.record_hash}.${artifact.kind}"`,
    "X-Content-Type-Options": "nosniff" }).send(await readArtifact(artifact));
});
router.get("/handshake/handoffs/:handoff_id/artifacts/:kind", async (req, res): Promise<void> => {
  const handoffId = handoffIdentifier.parse(req.params.handoff_id), deliveryId = uuid.parse(req.get("X-VEX-Delivery-Id"));
  if (req.get("X-VEX-Handoff-Id") !== handoffId) throw new DeliveryError(401, "Wrong handoff header.");
  const row = await rowBy(deliveryId);
  if (row.handoff_id !== handoffId || !row.metadata.launch || !row.metadata.body)
    throw new DeliveryError(404, "Artifact does not belong to this delivery.");
  const original = row.metadata.artifacts?.find(a => a.kind === req.params.kind);
  if (!original && req.params.kind === "vko" && row.state === "filed") {
    // SUPPLEMENTARY DELIVERY (operator ruling): a filed handoff whose original delivery carried only
    // PDF + JSON receives its VKO as a distinct, lawful supplement against the existing filing.
    // The 24-hour window governs the ORIGINAL delivery only and is deliberately not applied here.
    const supplement = await fileSupplementaryVko(row);
    res.set({ "Content-Type": supplement.content_type, "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "X-512-Delivery": "supplementary",
      "X-512-Supplements-Delivery-Id": row.id }).send(await readArtifact(supplement));
    return;
  }
  withinWindow(row);
  if (!original) throw new DeliveryError(404, "Artifact kind not found.");
  res.set({ "Content-Type": original.content_type, "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff" }).send(await readArtifact(original));
});

export async function pumpDeliveries() {
  // Persistent outbox with a database lease: survives worker restarts, prevents concurrent sends.
  const result = await pool.query<Row>(`
    UPDATE handshake_deliveries SET lease_until=now()+interval '45 seconds'
    WHERE id IN (SELECT id FROM handshake_deliveries
      WHERE state='pending' AND metadata ? 'deliveryCommand' AND next_attempt<=now() AND (lease_until IS NULL OR lease_until<now())
      ORDER BY next_attempt FOR UPDATE SKIP LOCKED LIMIT 5) RETURNING *`);
  await Promise.all(result.rows.map(async row => {
    let next: Date | null = null, state = "failed", message = "Return failed; filing unconfirmed.";
    const attempts = row.metadata.attempts ?? 0;
    try {
      withinWindow(row);
      const launch = row.metadata.launch;
      if (!launch || !row.metadata.body) throw new DeliveryError(422, "Verified return context is unavailable.");
      const outcome = await deliver(row.metadata.body, launch.return_destination, row.id, row.handoff_id!);
      message = outcome.message;
      if (outcome.filed) state = "filed";
      else if (outcome.retryable && attempts < BACKOFF.length) {
        state = "pending"; next = new Date(Date.now() + BACKOFF[attempts]);
      }
    } catch (e) { message = e instanceof DeliveryError ? e.message : "Return configuration failed; filing unconfirmed."; }
    await pool.query(`UPDATE handshake_deliveries SET state=$2,next_attempt=$3,lease_until=NULL,metadata=$4 WHERE id=$1`,
      [row.id, state, next, { ...row.metadata, attempts: attempts + 1, message }]);
  }));
}
const worker = setInterval(() => { void pumpDeliveries().catch(() => logger.error("Return outbox unavailable.")); }, 2000);
worker.unref();
// Every refusal is spoken: { code, error } — a stable code and one plain sentence the caller can show.
const DEFAULT_CODES: Record<number, string> = { 400: "HANDSHAKE_REQUEST_MALFORMED", 401: "HANDSHAKE_UNAUTHORIZED",
  403: "HANDSHAKE_FORBIDDEN", 404: "HANDSHAKE_NOT_FOUND", 409: "HANDSHAKE_CONFLICT", 410: "HANDSHAKE_GONE",
  422: "HANDSHAKE_REFUSED", 500: "HANDSHAKE_OPERATION_FAILED", 503: "HANDSHAKE_SERVICE_NOT_CONFIGURED" };
export function handshakeErrorHandler(err: unknown, req: Request, res: import("express").Response, _next: import("express").NextFunction) {
  // Body-parser refusals (malformed JSON, oversized body) arrive before the router; speak them too.
  const parser = (err as { type?: string; status?: number })?.type;
  if (parser === "entity.too.large") { res.status(413).json({ code: "HANDSHAKE_REQUEST_TOO_LARGE", error: "Handshake request body is too large." }); return; }
  const status = err instanceof DeliveryError ? err.status
    : (err as { name?: string })?.name === "ZodError" || parser === "entity.parse.failed" ? 400 : 500;
  const error = err instanceof DeliveryError ? err.message : status === 400 ? "Malformed handshake request." : "Handshake operation failed.";
  const code = (err instanceof DeliveryError && err.code) || DEFAULT_CODES[status] || `HANDSHAKE_HTTP_${status}`;
  // Service-side refusals are logged by code so deployment logs name the condition (no secret material).
  if (status >= 500) logger.warn({ code, status, path: req.path }, error);
  res.status(status).json({ code, error });
}
router.use(handshakeErrorHandler);
export default router;
