import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { STANDING_CAPACITIES, validateCapacities, holdsCapacity } from "../src/lib/standing-capacities";
import { renderCanonAgreementPdf, type CanonRenderInput } from "../src/lib/agreement-canon";
import { generateOfRecordDocuments } from "../src/lib/agreement-template-registry";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const STATEMENT = "The participant may publish on behalf of named principals, and answers for those declarations as its own.";
const fixture = async (): Promise<CanonRenderInput> =>
  JSON.parse(await readFile(new URL("./fixtures/agreement-826204a4.json", import.meta.url), "utf8"));
const pdfText = async (bytes: Uint8Array, first?: number, last?: number) => {
  const f = `${tmpdir()}/cap-${randomUUID()}.pdf`; await writeFile(f, bytes);
  return execFileSync("pdftotext", ["-layout", ...(first ? ["-f", String(first)] : []), ...(last ? ["-l", String(last)] : []), f, "-"], { encoding: "utf8" });
};

test("the one capacity: its exact wording; names no sponsor, campaign or object", () => {
  assert.deepEqual(Object.keys(STANDING_CAPACITIES), ["publish_on_behalf_of_named_principals"]);
  assert.equal(STANDING_CAPACITIES.publish_on_behalf_of_named_principals, STATEMENT);
});

test("capacities claim: declared ids bind with their statement; absent, null or empty hold none", () => {
  assert.deepEqual(validateCapacities(["publish_on_behalf_of_named_principals"]), [{ id: "publish_on_behalf_of_named_principals", statement: STATEMENT }]);
  for (const none of [undefined, null, []]) assert.equal(validateCapacities(none), undefined);
  assert.equal(holdsCapacity([{ id: "publish_on_behalf_of_named_principals", statement: STATEMENT }], "publish_on_behalf_of_named_principals"), true);
  assert.equal(holdsCapacity(undefined, "publish_on_behalf_of_named_principals"), false);
});

test("capacities claim: malformed is refused in plain words", () => {
  const cases: Array<[unknown, RegExp]> = [
    ["publish_on_behalf_of_named_principals", /capacities must be a list of capacity names/],
    [["sponsor:Acme"], /"sponsor:Acme" is not a standing capacity; the one capacity is publish_on_behalf_of_named_principals/],
    [[{ id: "publish_on_behalf_of_named_principals" }], /is not a standing capacity/],
    [["publish_on_behalf_of_named_principals", "publish_on_behalf_of_named_principals"], /declared twice/],
  ];
  for (const [raw, reason] of cases) assert.throws(() => validateCapacities(raw), (e: any) =>
    e.status === 422 && e.code === "HANDSHAKE_CAPACITIES_INVALID" && reason.test(e.message) && /\. Nothing was filed\.$/.test(e.message));
});

test("bound with the capacity: JSON carries it, PDF gains a page after the agreement's pages; without it, byte-identical", async () => {
  const input = await fixture(), canon = await renderCanonAgreementPdf(input);
  const now = Date.now; Date.now = () => Date.parse(input.record.bound_at) + 1000;
  try {
    const snapshot = { record: input.record, history: [], terms: { door: "generated" as const, text: input.termsText }, agreement_context: input.context };
    const capacities = validateCapacities(["publish_on_behalf_of_named_principals"])!;
    const without = await generateOfRecordDocuments(snapshot), bound = await generateOfRecordDocuments({ ...snapshot, capacities });
    assert.deepEqual(without.pdf, canon.bytes);
    assert.equal("capacities" in JSON.parse(without.json.toString("utf8")).x_512_handshake, false);
    const json = JSON.parse(bound.json.toString("utf8"));
    assert.deepEqual(json.x_512_handshake.capacities, [{ id: "publish_on_behalf_of_named_principals", statement: STATEMENT }]);
    assert.equal(holdsCapacity(json.x_512_handshake.capacities, "publish_on_behalf_of_named_principals"), true);
    assert.deepEqual(bound.receipt, without.receipt);
    const [a, b] = await Promise.all([PDFDocument.load(canon.bytes), PDFDocument.load(bound.pdf)]);
    assert.equal(b.getPageCount(), a.getPageCount() + 1);
    assert.equal(await pdfText(bound.pdf, 1, a.getPageCount()), await pdfText(canon.bytes));
    const page = (await pdfText(bound.pdf, b.getPageCount(), b.getPageCount())).replace(/\s+/g, " ");
    for (const words of ["STANDING CAPACITY — AS BOUND", STATEMENT, input.record.record_hash]) assert.ok(page.includes(words), words);
    // With official details too: official details page, then the capacity page.
    const od = { legal_entity_name: "X Ltd.", jurisdiction: null, registration_number: null, tax_number: null, business_licence_number: null, serial_titles: [] };
    const both = await generateOfRecordDocuments({ ...snapshot, official_details: od, capacities });
    const pages = (await pdfText(both.pdf)).split("\f");
    assert.match(pages[a.getPageCount()], /OFFICIAL DETAILS — AS BOUND/); assert.match(pages[a.getPageCount() + 1], /STANDING CAPACITY — AS BOUND/);
    const hashes = new Set<string>();
    for (let i = 0; i < 20; i++) hashes.add(sha((await generateOfRecordDocuments({ ...snapshot, capacities })).pdf));
    assert.equal(hashes.size, 1);
  } finally { Date.now = now; }
});
