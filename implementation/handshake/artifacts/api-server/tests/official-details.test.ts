import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { validateOfficialDetails, appendOfficialDetailsPage, ISSN_SHAPE, OFFICIAL_DETAILS_FIELDS } from "../src/lib/official-details";
import { renderCanonAgreementPdf, type CanonRenderInput } from "../src/lib/agreement-canon";
import { generateOfRecordDocuments } from "../src/lib/agreement-template-registry";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const fixture = async (): Promise<CanonRenderInput> =>
  JSON.parse(await readFile(new URL("./fixtures/agreement-826204a4.json", import.meta.url), "utf8"));
const pdfText = (bytes: Uint8Array, first?: number, last?: number) => {
  const f = `${tmpdir()}/od-${randomUUID()}.pdf`;
  return writeFile(f, bytes).then(() => execFileSync("pdftotext",
    ["-layout", ...(first ? ["-f", String(first)] : []), ...(last ? ["-l", String(last)] : []), f, "-"], { encoding: "utf8" }));
};
// The block exactly as PRIME builds and signs it (vex-prime PR #178): six keys, nulls for unstated.
const full = { legal_entity_name: "HyperEdgeX Inc.", jurisdiction: "Canada · Ontario", registration_number: "1000123456",
  tax_number: "123456789RC0001", business_licence_number: "BL-1",
  serial_titles: [{ title: "The Machine Speed Papers", issn: "2817-123X" }, { title: "512 Notes", issn: "1234-5679" }] };
const sparse = { legal_entity_name: "Sparse Publisher", jurisdiction: null, registration_number: null, tax_number: null,
  business_licence_number: null, serial_titles: [] };

test("official_details: the PRIME contract shape, key for key; values verbatim; unstated null; absent stays absent", () => {
  assert.deepEqual([...OFFICIAL_DETAILS_FIELDS], ["legal_entity_name", "jurisdiction", "registration_number", "tax_number", "business_licence_number", "serial_titles"]);
  assert.equal(validateOfficialDetails(undefined), undefined);
  assert.deepEqual(validateOfficialDetails(full), full);
  assert.deepEqual(validateOfficialDetails(sparse), sparse);
  assert.deepEqual(validateOfficialDetails({ legal_entity_name: "Sparse Publisher" }), sparse);
});

test("official_details: ISSN shape is ####-#### with a digit or X last; shape only", () => {
  for (const ok of ["2817-123X", "1234-5679", "0317-8471"]) assert.match(ok, ISSN_SHAPE);
  for (const bad of ["12345678", "1234-567x", "1234-56789", "ABCD-1234", " 1234-5679", "1234–5679"]) assert.doesNotMatch(bad, ISSN_SHAPE);
});

test("official_details: malformed blocks are refused in plain words, naming the problem", () => {
  const cases: Array<[unknown, RegExp]> = [
    ["a string", /official_details must be an object of named fields/],
    [[], /official_details must be an object of named fields/],
    [{ registration_jurisdiction: { country: "Canada" } }, /unknown field registration_jurisdiction; the fields are legal_entity_name, jurisdiction/],
    [{ serial_titles: "Title 1234-5679" }, /serial_titles must be a list of title and ISSN pairs/],
    [{ serial_titles: { title: "T", issn: "1234-5679" } }, /serial_titles must be a list of title and ISSN pairs/],
    [{ serial_titles: [{ title: "T" }] }, /serial_titles item 1 must be a pair of exactly title and issn/],
    [{ serial_titles: [{ title: "T", issn: "1234-5679", extra: 1 }] }, /must be a pair of exactly title and issn/],
    [{ serial_titles: [{ title: "", issn: "1234-5679" }] }, /serial_titles item 1 title is blank/],
    [{ serial_titles: [{ title: "T", issn: "12345678" }] }, /ISSN "12345678" is not in the shape ####-####, with the last character a digit or X/],
    [{ jurisdiction: { country: "Canada" } }, /jurisdiction must be text, or null if not stated/],
    [{ tax_number: 123 }, /tax_number must be text, or null if not stated/],
    [{ registration_number: "   " }, /registration_number is blank; send null if it is not stated/],
  ];
  for (const [block, reason] of cases) assert.throws(() => validateOfficialDetails(block), (e: any) =>
    e.status === 422 && e.code === "HANDSHAKE_OFFICIAL_DETAILS_INVALID" && reason.test(e.message)
      && /^Official details refused: .+\. Nothing was filed\.$/.test(e.message));
});

test("PDF: the block is a page appended after the canon pages; the canon pages are unchanged; without it the PDF is byte-identical", async () => {
  const input = await fixture(), canon = await renderCanonAgreementPdf(input);
  assert.equal(`${canon.sha256}  agreement-v0.5.golden.pdf\n`, await readFile(new URL("./fixtures/agreement-v0.5.golden.sha256", import.meta.url), "utf8"));
  const now = Date.now; Date.now = () => Date.parse(input.record.bound_at) + 1000;
  try {
    const snapshot = { record: input.record, history: [], terms: { door: "generated" as const, text: input.termsText }, agreement_context: input.context };
    const without = await generateOfRecordDocuments(snapshot), withBlock = await generateOfRecordDocuments({ ...snapshot, official_details: full });
    assert.deepEqual(without.pdf, canon.bytes);                    // no block: byte-identical to the canon golden
    assert.equal("official_details" in JSON.parse(without.json.toString("utf8")).x_512_handshake, false);
    assert.deepEqual(JSON.parse(withBlock.json.toString("utf8")).x_512_handshake.official_details, full);
    assert.deepEqual(withBlock.receipt, without.receipt);           // the receipt's shape and values are unchanged
    const [a, b] = await Promise.all([PDFDocument.load(canon.bytes), PDFDocument.load(withBlock.pdf)]);
    assert.equal(b.getPageCount(), a.getPageCount() + 1);
    assert.equal(await pdfText(withBlock.pdf, 1, a.getPageCount()), await pdfText(canon.bytes)); // canon pages as rendered
    assert.equal(b.getCreationDate()?.toISOString(), a.getCreationDate()?.toISOString());
    const appended = await pdfText(withBlock.pdf, b.getPageCount(), b.getPageCount());
    for (const line of ["OFFICIAL DETAILS — AS BOUND", "Legal name: HyperEdgeX Inc.", "Registered in: Canada · Ontario",
      "Company or incorporation number: 1000123456", "Tax number: 123456789RC0001", "Business licence number: BL-1",
      "Serial title, with its ISSN: The Machine Speed Papers — ISSN 2817-123X", "Serial title, with its ISSN: 512 Notes — ISSN 1234-5679",
      input.record.record_hash, `Official details — as bound · ${input.record.record_hash.slice(0, 16)} · Appended page`])
      assert.ok(appended.includes(line), line);
    const declines = await pdfText(await appendOfficialDetailsPage(canon.bytes, sparse, input.record.record_hash));
    for (const line of ["Registered in: Not stated.", "Company or incorporation number: Not stated.", "Tax number: Not stated.",
      "Business licence number: Not stated.", "Serial title, with its ISSN: Not stated."]) assert.ok(declines.includes(line), line);
  } finally { Date.now = now; }
});

test("DETERMINISM with the block: 100 renders give one hash", async () => {
  const input = await fixture(), canon = (await renderCanonAgreementPdf(input)).bytes, hashes = new Set<string>();
  for (let i = 0; i < 100; i++) hashes.add(sha(await appendOfficialDetailsPage(canon, full, input.record.record_hash)));
  assert.equal(hashes.size, 1);
});

test("the appended page's wording lives in official-details.ts; the canon folder is untouched by it", async () => {
  const canon = await readFile(new URL("../../../agreement-template/CANON.md", import.meta.url), "utf8");
  for (const words of ["Official details", "Legal name", "Company or incorporation number", "Tax number", "ISSN"])
    assert.equal(canon.includes(words), false, words);
});
