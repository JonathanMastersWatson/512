import { DeliveryError } from "./handoff-auth";
import { appendAsBoundPage } from "./official-details";
import { canonDir } from "./agreement-canon";

/**
 * STANDING CAPACITIES — THE CAPACITY LINE: "ON BEHALF OF" (operator's commission, 2026-12-11).
 *
 * A capacity is a power the participant declares once, at the declaration level, beside its other
 * standing terms. It names no sponsor, no campaign and no object: it is the power, not its uses. It
 * travels in the signed bind launch as the claim `capacities`, a list of capacity ids, and is frozen
 * into the agreement record at bind: the agreement JSON (x_512_handshake.capacities, each id with its
 * exact statement) and an "as bound" page appended after the agreement's pages. The kernel, its
 * record, the handshake exchange, identity and every existing declaration field are untouched. A
 * declaration bound without it does not carry it, and nothing is back-filled. VEX PRIME records, on
 * each sponsored declaration act, the handoff it was made under (vex-prime PR #193); the agreement JSON
 * delivered for that handoff is where the capacity is read.
 *
 * The statements are fixed text, held here (as with the official-details page: the canon folder holds
 * the agreement's settled wording and is not touched). A change to a statement is a new capacity id.
 */
export const STANDING_CAPACITIES = Object.freeze({
  publish_on_behalf_of_named_principals:
    "The participant may publish on behalf of named principals, and answers for those declarations as its own.",
} as const);
export type CapacityId = keyof typeof STANDING_CAPACITIES;
export type BoundCapacity = { id: CapacityId; statement: string };

const refuse = (reason: string): never => {
  throw new DeliveryError(422, `Standing capacities refused: ${reason}. Nothing was filed.`, "HANDSHAKE_CAPACITIES_INVALID");
};

/** Ids as declared → the bound capacities, each with its exact statement. Absent or empty → none held. */
export function validateCapacities(raw: unknown): BoundCapacity[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) return refuse("capacities must be a list of capacity names");
  const known = Object.keys(STANDING_CAPACITIES);
  const seen = new Set<string>();
  for (const id of raw) {
    if (typeof id !== "string" || !known.includes(id))
      return refuse(`${JSON.stringify(id)} is not a standing capacity; the one capacity is ${known.join(", ")}`);
    if (seen.has(id)) return refuse(`${id} is declared twice`);
    seen.add(id);
  }
  if (!raw.length) return undefined; // declared none: holds none, exactly as a declaration without the claim
  return (raw as CapacityId[]).map(id => ({ id, statement: STANDING_CAPACITIES[id] }));
}

/** Whether a bound declaration's capacities hold the named capacity (for a reader of the agreement JSON). */
export const holdsCapacity = (capacities: unknown, id: CapacityId) =>
  Array.isArray(capacities) && capacities.some(c => (c as BoundCapacity)?.id === id && (c as BoundCapacity)?.statement === STANDING_CAPACITIES[id]);

/** The appended page's fixed words. */
export const STANDING_CAPACITIES_PAGE = Object.freeze({
  heading: "Standing capacity — as bound",
  lead: "Declared by the participant at bind time, as a standing term of its declaration, naming no principal:",
  bound_with: "Bound with the declaration whose fingerprint is {declaration_hash}.",
  footer: "Standing capacity — as bound · {declaration_short} · Appended page",
});

export function appendCapacitiesPage(agreementPdf: Uint8Array, capacities: BoundCapacity[], declarationHash: string, dir = canonDir()) {
  const w = STANDING_CAPACITIES_PAGE;
  return appendAsBoundPage(agreementPdf, {
    heading: w.heading, subject: "Standing capacities",
    groups: [[w.lead], capacities.map(c => c.statement), [w.bound_with.replace("{declaration_hash}", declarationHash)]],
    footer: w.footer.replace("{declaration_short}", declarationHash.slice(0, 16)),
  }, dir);
}
