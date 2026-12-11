import { randomBytes, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { digest, DeliveryError, type Launch } from "./handoff-auth";
import { verifyLaunchWithIdentity } from "./prime-identity";
import { validateCarriedAnswers } from "./carried-answers";
import { validateOfficialDetails } from "./official-details";
import { validateCapacities } from "./standing-capacities";
import { prepareHeadless, bindHeadlessly } from "./headless-bind";
import { discardUnboundGeneratedTerms } from "./agreement-storage";
import { logger } from "./logger";
export { validateCarriedAnswers } from "./carried-answers";

type LaunchRow = {
  id: string; handoff_id: string; access_hash: string;
  metadata: { launch: Launch; launchEnvelope: string; pickup?: { hash: string; expires: number; used?: boolean } };
};
export async function receiveLaunch(handoffId: string, envelope: string) {
  const launch = await verifyLaunchWithIdentity(envelope);
  if (launch.handoff_id !== handoffId) throw new DeliveryError(401, "Signed launch handoff does not match the path.", "HANDSHAKE_LAUNCH_PATH_MISMATCH");
  // Preserve original keys: parsers may omit special keys such as __proto__.
  const rawAnswers = JSON.parse(Buffer.from(envelope.split(".")[1], "base64url").toString("utf8")).answers ?? {};
  validateCarriedAnswers(rawAnswers, launch.declaration_complete === true);
  // Official details: checked before anything is registered, so a refusal files nothing.
  const official = validateOfficialDetails(JSON.parse(Buffer.from(envelope.split(".")[1], "base64url").toString("utf8")).official_details);
  if (official && launch.declaration_complete !== true)
    throw new DeliveryError(422, "Official details can only travel with a complete bind launch; this launch hands the declaration to a browser, which does not carry them. Nothing was filed.",
      "HANDSHAKE_OFFICIAL_DETAILS_INVALID");
  // Standing capacities: checked before anything is registered, so a refusal files nothing.
  const capacities = validateCapacities(JSON.parse(Buffer.from(envelope.split(".")[1], "base64url").toString("utf8")).capacities);
  if (capacities && launch.declaration_complete !== true)
    throw new DeliveryError(422, "Standing capacities can only travel with a complete bind launch; this launch hands the declaration to a browser, which does not carry them. Nothing was filed.",
      "HANDSHAKE_CAPACITIES_INVALID");
  const prepared = launch.declaration_complete === true ? prepareHeadless(launch) : undefined;
  const token = randomBytes(32).toString("base64url"), id = randomUUID();
  const inserted = await pool.query(`
    INSERT INTO handshake_deliveries (id,handoff_id,launch_jti,access_hash,state,metadata)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
  [id, launch.handoff_id, launch.jti, digest(randomBytes(32)), prepared ? "generating" : "launched",
    { launch, launchEnvelope: envelope, pickup: { hash: digest(token), expires: Date.now() + 600000 } }]);
  if (!inserted.rowCount) throw new DeliveryError(409, "Handoff already registered; launch replay refused.", "HANDSHAKE_LAUNCH_REPLAY");
  if (prepared) {
    try { await bindHeadlessly(id, launch, prepared); }
    catch (error) {
      // No invalid/kernel-refused launch remains registered. A successfully bound
      // snapshot whose document storage failed is preserved and truthfully blocked.
      const removed = await pool.query("DELETE FROM handshake_deliveries WHERE id=$1 AND record_hash IS NULL RETURNING metadata", [id]);
      const terms = removed.rows[0]?.metadata.generatedTerms;
      if (terms) {
        try { await discardUnboundGeneratedTerms(terms); }
        catch { logger.warn({ deliveryId: id }, "Unbound private terms object cleanup failed; no public reference remains."); }
      }
      throw error;
    }
  }
  return { pickup_token: token };
}
export async function resolveLaunch(handoffId: string, pickupToken: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = (await client.query<LaunchRow>(
      "SELECT * FROM handshake_deliveries WHERE handoff_id=$1 FOR UPDATE", [handoffId])).rows[0];
    const pickup = row?.metadata.pickup;
    if (!pickup || pickup.used || pickup.expires <= Date.now() || pickup.hash !== digest(pickupToken))
      throw new DeliveryError(401, "Carried answers could not be retrieved; pickup is invalid, expired or already used.");
    const launch = await verifyLaunchWithIdentity(row.metadata.launchEnvelope);
    if (launch.declaration_complete) throw new DeliveryError(409, "Declaration bound headlessly; use VEX PRIME to send its receipt.");
    const capability = randomBytes(32).toString("base64url");
    await client.query(`UPDATE handshake_deliveries SET access_hash=$2,
      metadata=jsonb_set(metadata,'{pickup,used}','true'::jsonb) WHERE id=$1`, [row.id, digest(capability)]);
    await client.query("COMMIT");
    return { handoff_id: handoffId, delivery_id: row.id, answers: launch.answers ?? {}, access_token: capability };
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
