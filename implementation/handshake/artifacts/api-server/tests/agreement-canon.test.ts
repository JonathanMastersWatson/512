import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, cp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { CORE_FIELDS, FIXED_ATTESTATIONS, validateBindRecord, verifyBindRecordHash } from "@workspace/kernel-512";
import { generateDocuments } from "../src/lib/agreement-documents";
import { canonDir, loadCanon, parseRegistry, planCanonAgreement, renderCanonAgreementPdf, type CanonRenderInput } from "../src/lib/agreement-canon";
import { AGREEMENT_TEMPLATE_REGISTRY, bindPath, generateOfRecordDocuments, makeOfRecordGenerator, ofRecordTemplate, requireBindingTemplate } from "../src/lib/agreement-template-registry";

const sha = (b: string | Uint8Array) => createHash("sha256").update(b).digest("hex");
const fixtures = new URL("./fixtures/", import.meta.url);
const fixture = async (): Promise<CanonRenderInput> => JSON.parse(await readFile(new URL("agreement-826204a4.json", fixtures), "utf8"));
const CANON = canonDir();
const work = await mkdtemp(join(tmpdir(), "agreement-canon-"));
const pdfText = async (bytes: Buffer, name: string) => {
  const path = join(work, `${name}.pdf`); await writeFile(path, bytes);
  return execFileSync("pdftotext", ["-layout", path, "-"], { encoding: "utf8" });
};
const withinBound = <T>(input: CanonRenderInput, run: () => Promise<T>) => {
  const now = Date.now; Date.now = () => Date.parse(input.record.bound_at) + 1000;
  return run().finally(() => { Date.now = now; });
};
/** A scratch copy of the canon folder, optionally edited, with the registry hashes kept honest or not. */
async function scratchCanon(edit?: { canon?: (s: string) => string; presentation?: (s: string) => string; registry?: (r: any[]) => any[]; rehash?: boolean }) {
  const dir = await mkdtemp(join(work, "canon-")); await cp(CANON, dir, { recursive: true });
  if (edit?.canon) await writeFile(join(dir, "CANON.md"), edit.canon(await readFile(join(dir, "CANON.md"), "utf8")));
  if (edit?.presentation) await writeFile(join(dir, "PRESENTATION.md"), edit.presentation(await readFile(join(dir, "PRESENTATION.md"), "utf8")));
  const versions = await readFile(join(dir, "VERSIONS.md"), "utf8");
  let registry = parseRegistry(versions) as any[];
  if (edit?.rehash) registry = registry.map(e => e.version === "0.6"
    ? { ...e, canon_sha256: sha(Buffer.from(require_(join(dir, "CANON.md")))) } : e);
  if (edit?.registry) registry = edit.registry(registry);
  await writeFile(join(dir, "VERSIONS.md"), versions.replace(/```json\n[\s\S]*?\n```/, "```json\n" + JSON.stringify(registry, null, 2) + "\n```"));
  return dir;
}
import { readFileSync } from "node:fs";
const require_ = (p: string) => readFileSync(p);

test("canon home: words, map, dress, registry, log and the dress's fonts; hashes are the ones registered for 0.6", async () => {
  assert.deepEqual((await readdir(CANON)).sort(), ["CANON.md", "CHANGELOG.md", "FIELD-MAP.json", "PRESENTATION.md", "VERSIONS.md", "fonts"]);
  assert.deepEqual((await readdir(join(CANON, "fonts"))).sort(), ["Fraunces9pt-Regular.ttf", "Fraunces9pt-SemiBold.ttf", "OFL.txt"]);
  const v06 = AGREEMENT_TEMPLATE_REGISTRY.find(e => e.version === "0.6")!;
  assert.equal(sha(await readFile(join(CANON, "CANON.md"))), v06.canon_sha256);
  assert.equal(sha(await readFile(join(CANON, "FIELD-MAP.json"))), v06.field_map_sha256);
  assert.equal(sha(await readFile(join(CANON, "PRESENTATION.md"))), v06.presentation_sha256);
  const { presentation } = await loadCanon("0.6");
  for (const font of Object.values(presentation.fonts)) assert.equal(sha(await readFile(join(CANON, font.file))), font.sha256);
  assert.equal(v06.canon_sha256, "a20e64ed21027c85c2bd6993f1002b6e10a7e41d8beee11df4cf3eee00d97b67");
});

test("one place: no canon line is restated in the app's source (other documents' own texts excepted)", async () => {
  const canon = await readFile(join(CANON, "CANON.md"), "utf8");
  const lines = canon.split("\n").map(l => l.replace(/⟦[^⟧]*⟧?/g, "").replace(/^[-#* ]+|[*"]+$/g, "").trim()).filter(l => l.length >= 18);
  const src = new URL("../src/", import.meta.url), hits: string[] = [];
  const walk = async (dir: URL): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (e.isDirectory()) { await walk(new URL(`${e.name}/`, dir)); continue; }
      // Other documents with their own words: the superseded v0.3 candidate, the incumbent renderer,
      // the VKO composer (versioned separately) and the generated Door 1 terms.
      if (["agreement-template.ts", "agreement-documents.ts", "agreement-vko.ts", "headless-bind.ts"].includes(e.name)) continue;
      const text = await readFile(new URL(e.name, dir), "utf8");
      for (const line of lines) if (text.includes(line)) hits.push(`${e.name}: ${line}`);
    }
  };
  await walk(src);
  assert.deepEqual(hits, []);
});

test("field map matches the kernel: every worksheet field but the two service-computed ones, CORE then DEEP", async () => {
  const { map } = await loadCanon("0.6");
  const mapped = map.sections.flatMap(s => [...s.core, ...s.deep, ...(s.sentence ?? [])]);
  assert.equal(mapped.length, 37); assert.equal(new Set(mapped).size, 37);
  assert.deepEqual(new Set(mapped), new Set(CORE_FIELDS.map(f => f.id).filter(id => !map.never_in_sections.includes(id))));
  const tier = new Map(CORE_FIELDS.map(f => [f.id, f.tier]));
  for (const s of map.sections) {
    for (const id of s.core) assert.equal(tier.get(id), "CORE", id);
    for (const id of s.deep) assert.equal(tier.get(id), "DEEP", id);
  }
  assert.deepEqual(map.sections.filter(s => s.attestation).map(s => s.attestation!.id).sort(), FIXED_ATTESTATIONS.map(a => a.id).sort());
});

test("GOLDEN RECORD: 826204a4 rendered under v0.6 matches the checked-in golden byte-for-byte", async () => {
  const input = await fixture();
  assert.equal(input.record.record_hash, "842d0cfebccd7a7fe180d10715291976598386d9406c113a3f7889fb53fd8929");
  assert.equal((await validateBindRecord(input.record)).ok, true);
  assert.equal(await verifyBindRecordHash(input.record), true);
  const output = await renderCanonAgreementPdf(input, "0.6");
  assert.deepEqual(output.bytes, await readFile(new URL("agreement-v0.6.golden.pdf", fixtures)));
  assert.equal(`${output.sha256}  agreement-v0.6.golden.pdf\n`, await readFile(new URL("agreement-v0.6.golden.sha256", fixtures), "utf8"));
  assert.equal(output.plan.blocks.map(b => `[${b.slot}]\n${b.text}`).join("\n\n") + "\n",
    await readFile(new URL("agreement-v0.6.golden.txt", fixtures), "utf8"));
  assert.deepEqual(output.fallbacks, ["channel_name: using artifact_name", "account_name: using accountable_party"]);
});

test("DETERMINISM: 100 renders of one record give one file hash", async () => {
  const input = await fixture(), hashes = new Set<string>();
  for (let i = 0; i < 100; i++) hashes.add((await renderCanonAgreementPdf(input, "0.6")).sha256);
  assert.equal(hashes.size, 1);
  assert.equal([...hashes][0], (await readFile(new URL("agreement-v0.6.golden.sha256", fixtures), "utf8")).split(" ")[0]);
});

test("SLOT ISOLATION: one changed answer changes only that field's lines", async () => {
  const input = await fixture(), changed = structuredClone(input);
  // Renderer-only mutation: not a new bind, no hash recomputed or filed.
  changed.record.fields.find(f => f.id === "access")!.value = "ISOLATED SLOT";
  const a = await planCanonAgreement(input), b = await planCanonAgreement(changed);
  assert.deepEqual(a.blocks.flatMap((x, i) => x.text === b.blocks[i].text ? [] : [x.slot]), ["access"]);
  const ta = (await pdfText((await renderCanonAgreementPdf(input)).bytes, "iso-a")).split("\n");
  const tb = (await pdfText((await renderCanonAgreementPdf(changed)).bytes, "iso-b")).split("\n");
  assert.equal(ta.length, tb.length);
  const diff = ta.flatMap((line, i) => line === tb[i] ? [] : [tb[i]]);
  assert.equal(diff.length, 1); assert.match(diff[0], /Who may come in: ISOLATED SLOT/);
});

test("DECLINE COVERAGE: every DEEP decline renders 'Not stated.' in its fixed place; 37 fields in = 37 out", async () => {
  const input = await fixture();
  const deep = new Set(CORE_FIELDS.filter(f => f.tier === "DEEP").map(f => f.id));
  for (const f of input.record.fields) if (deep.has(f.id)) { f.state = "declared_null"; f.value = null; }
  const { map, model } = await loadCanon("0.6"), plan = await planCanonAgreement(input);
  const ids = plan.blocks.flatMap(b => b.fieldIds ?? []);
  assert.equal(ids.length, 37); assert.equal(new Set(ids).size, 37);
  const labels = new Map(model.sections.flatMap(s => s.lines.flatMap(l => l.kind === "field" ? [[l.slot, l.label] as const] : [])));
  let declined = 0;
  for (const s of map.sections) for (const id of s.deep) {
    assert.equal(plan.blocks.find(b => b.slot === id)?.text, `${labels.get(id)}: Not stated.`); declined++;
  }
  // Their fixed place: each in map order inside its own section.
  const order = plan.blocks.flatMap(b => b.fieldIds?.length === 1 ? [b.fieldIds[0]] : []);
  assert.deepEqual(order, map.sections.flatMap(s => [...s.core, ...s.deep]));
  const text = await pdfText((await renderCanonAgreementPdf(input)).bytes, "declined");
  const sections = text.slice(text.indexOf("1 · ACCOUNTABILITY"), text.indexOf("7 · BINDING"));
  assert.equal((sections.match(/Not stated\./g) ?? []).length, declined + 2 /* terms sentence: version and address declined */
    - (input.record.fields.find(f => f.id === "terms.version")?.state === "declared_value" ? 1 : 0)
    - (input.record.fields.find(f => f.id === "terms.reference_uri")?.state === "declared_value" ? 1 : 0));
  assert.doesNotMatch(text, /Decline to answer|entity\.human_contact|terms\.hash/);
});

test("structure: header, parties, sections 1-7, exact terms, receipt; footer and record dates on every page", async () => {
  const input = await fixture(), out = await renderCanonAgreementPdf(input);
  assert.deepEqual(out.plan.blocks.filter(b => b.style === "heading").map(b => b.text), ["THE PARTIES",
    "1 · ACCOUNTABILITY", "2 · PARTICIPATION", "3 · EXIT", "4 · TERMS", "5 · CHANGE NOTICE", "6 · HUMAN ESCALATION",
    "7 · BINDING", "THE TERMS — EXACT TEXT", "RETURN RECEIPT"]);
  assert.equal(out.plan.blocks[0].text, "512 AGREEMENT");
  assert.equal(out.plan.blocks.find(b => b.slot === "status")?.text, "Unwitnessed declaration. Not a countersigned agreement.");
  assert.equal(out.plan.blocks.find(b => b.slot === "7 · BINDING/consent_text")?.text, input.context.consent.consent_text);
  assert.equal(out.plan.blocks.find(b => b.slot === "THE TERMS — EXACT TEXT/terms_exact")?.text, input.termsText);
  assert.deepEqual(out.plan.blocks.filter(b => b.slot.startsWith("RETURN RECEIPT/")).map(b => b.slot.split("/")[1]),
    ["declaration_hash", "terms_hash", "bound_at", "worksheet_ref", "kernel_checksum", "pinned_kernel_version"]);
  const pdf = await PDFDocument.load(out.bytes, { updateMetadata: false });
  assert.equal(pdf.getCreationDate()?.toISOString(), input.record.bound_at.replace(/\.\d{3}Z$/, ".000Z"));
  assert.equal(pdf.getModificationDate()?.toISOString(), pdf.getCreationDate()?.toISOString());
  const pages = (await pdfText(out.bytes, "pages")).split("\f").filter(s => s.trim());
  assert.equal(pages.length, pdf.getPageCount());
  pages.forEach((page, i) => assert.ok(page.includes(
    `${out.plan.channel} · ${out.plan.account} · ${input.record.record_hash.slice(0, 16)} · Page ${i + 1} of ${pages.length}`)));
  // Exact terms: the embedded quotation is the original UTF-8 bytes covered by the terms hash.
  const embedded = [...pdf.context.enumerateIndirectObjects()].map(([, o]) => o)
    .find(o => o instanceof PDFRawStream && o.dict.get(PDFName.of("Type")) === PDFName.of("EmbeddedFile")) as PDFRawStream;
  const bytes = inflateSync(Buffer.from(embedded.contents));
  assert.deepEqual(bytes, Buffer.from(input.termsText, "utf8"));
  assert.equal(sha(bytes), input.record.attestations.onboarding.terms_hash);
});

test("refusals are named, never improvised", async () => {
  const input = await fixture();
  const withField = (id: string, value: unknown) => { const i = structuredClone(input);
    i.record.fields.find(f => f.id === id)!.state = "declared_value"; i.record.fields.find(f => f.id === id)!.value = value as never; return i; };
  await assert.rejects(planCanonAgreement(withField("entity.registration_number",
    { verification_class: "verified", evidence_ref: "registry:check", verification_claim: "verified_without_retention" })),
    /AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED/);
  await assert.rejects(planCanonAgreement(withField("rights.chain_of_title_hash", { identifier: "abc", verification_class: "verifiable" })),
    /AGREEMENT_IDENTIFIER_EVIDENCE_MISSING/);
  assert.equal((await planCanonAgreement(withField("rights.chain_of_title_hash",
    { identifier: "abc", verification_class: "verified", evidence_ref: "ledger:1" }))).blocks.find(b => b.slot === "rights.chain_of_title_hash")?.text,
    "Chain of title, by fingerprint: abc — verified against ledger:1.");
  assert.equal((await planCanonAgreement(withField("support.response_sla", { value: 4, unit: "ignored", as_of_date: "2026-11-15" })))
    .blocks.find(b => b.slot === "support.response_sla")?.text, "An answer comes within: 4 hours (as of 2026-11-15).");
  for (const witnessing of ["unknown", undefined])
    await assert.rejects(planCanonAgreement({ ...input, context: { ...input.context, witnessing } as never }), /AGREEMENT_WITNESSING_UNKNOWN/);
  await assert.rejects(planCanonAgreement({ ...input, context: { ...input.context, witnessing: "witnessed" } }), /AGREEMENT_INPUT_MISSING: witness_name/);
  assert.equal((await planCanonAgreement({ ...input, context: { ...input.context, witnessing: "witnessed",
    witness: { witness_name: "CVS Witness", cvs_receipt_reference: "cvs:rcpt:1" } } })).blocks.find(b => b.slot === "status")?.text,
    "Witnessed by CVS Witness · Receipt cvs:rcpt:1");
  await assert.rejects(planCanonAgreement({ ...input, context: { ...input.context, consent: undefined } as never }), /AGREEMENT_CONSENT_EVIDENCE_MISSING/);
  await assert.rejects(planCanonAgreement({ ...input, context: { ...input.context,
    consent: { ...input.context.consent, consented_at: "2000-01-01T00:00:00Z" } } }), /AGREEMENT_CONSENT_EVIDENCE_MISMATCH/);
  await assert.rejects(planCanonAgreement({ ...input, termsText: input.termsText + "\n" }), /AGREEMENT_TERMS_HASH_MISMATCH/);
});

test("canon cannot drift: an edited CANON.md without a new registered version refuses; a broken map order refuses", async () => {
  const input = await fixture();
  const edited = await scratchCanon({ canon: s => s.replace("Lands shut out:", "Countries excluded:") });
  await assert.rejects(planCanonAgreement(input, "0.6", edited), /AGREEMENT_CANON_DRIFT/);
  const reordered = await scratchCanon({ rehash: true, canon: s => s.replace("LEI: ⟦identity.lei⟧\nDUNS: ⟦identity.duns⟧", "DUNS: ⟦identity.duns⟧\nLEI: ⟦identity.lei⟧") });
  await assert.rejects(planCanonAgreement(input, "0.6", reordered), /AGREEMENT_CANON_FIELD_ORDER/);
  // A deliberate wording change, registered, renders the new words: an edit there, not a dig through code.
  const reworded = await scratchCanon({ rehash: true, canon: s => s.replace("Lands shut out:", "Countries excluded:") });
  assert.equal((await planCanonAgreement(input, "0.6", reworded)).blocks.find(b => b.slot === "access.geographic_restrictions")?.text,
    "Countries excluded: Not stated.");
});

test("REGISTRY: 0.6 OF RECORD for headless binds, incumbent OF RECORD for browser completions, scope and blockers recorded", async () => {
  const v06 = AGREEMENT_TEMPLATE_REGISTRY.find(e => e.version === "0.6")!;
  const incumbent = AGREEMENT_TEMPLATE_REGISTRY.find(e => e.version === "incumbent")!;
  assert.equal(v06.status, "OF RECORD"); assert.deepEqual(v06.scope!.bind_paths, ["headless"]);
  assert.equal(incumbent.status, "OF RECORD"); assert.deepEqual(incumbent.scope!.bind_paths, ["browser_completion"]);
  assert.equal(v06.decision.by, "operator"); assert.equal(v06.decision.date, "2026-12-10");
  assert.match(v06.decision.text, /body type reduced from 11\.25 pt to 10\.5 pt/);
  const v05 = AGREEMENT_TEMPLATE_REGISTRY.find(e => e.version === "0.5")!;
  assert.equal(v05.status, "SUPERSEDED"); assert.equal(v05.scope, undefined);
  assert.equal(v06.legal_review.state, "DEFERRED"); assert.equal(v06.legal_review.outcome, null);
  assert.deepEqual((v06 as any).blockers.map((b: any) => b.path), ["headless", "browser_completion", "browser_completion"]);
  assert.equal(AGREEMENT_TEMPLATE_REGISTRY.find(e => e.version === "0.3")!.status, "SUPERSEDED");
  assert.equal(ofRecordTemplate(AGREEMENT_TEMPLATE_REGISTRY, "headless").version, "0.6");
  assert.equal(ofRecordTemplate(AGREEMENT_TEMPLATE_REGISTRY, "browser_completion").version, "incumbent");
  assert.equal(requireBindingTemplate("0.6").version, "0.6");
  assert.throws(() => requireBindingTemplate("0.3"), /AGREEMENT_TEMPLATE_REVIEW_REQUIRED/);
  // Exactly one OF RECORD per path: an overlapping or missing scope is refused.
  assert.throws(() => ofRecordTemplate(AGREEMENT_TEMPLATE_REGISTRY.map(e => e.version === "incumbent" ? { ...e, scope: undefined } : e)),
    /exactly one OF RECORD required for headless/);
  assert.throws(() => ofRecordTemplate(AGREEMENT_TEMPLATE_REGISTRY.filter(e => e.version !== "incumbent")),
    /exactly one OF RECORD required for browser_completion/);
});

test("SELECTION: a headless bind renders the canon version of record (face names it); a browser completion renders the incumbent, bytes unchanged", async () => {
  const input = await fixture();
  await withinBound(input, async () => {
    const terms = { door: "generated" as const, text: input.termsText };
    const headless = { record: input.record, history: [], terms, agreement_context: input.context };
    const browser = { record: input.record, history: [], terms };
    assert.equal(bindPath(headless), "headless"); assert.equal(bindPath(browser), "browser_completion");
    const incumbent = await generateDocuments(browser);
    const h = await generateOfRecordDocuments(headless), b = await generateOfRecordDocuments(browser);
    assert.deepEqual(h.pdf, (await renderCanonAgreementPdf(input, "0.6")).bytes);
    assert.deepEqual(h.json, incumbent.json); assert.deepEqual(h.receipt, incumbent.receipt);
    assert.deepEqual(b.pdf, incumbent.pdf); assert.deepEqual(b.json, incumbent.json);
    const hFace = await pdfText(h.pdf, "face-headless"), bFace = await pdfText(b.pdf, "face-browser");
    assert.match(hFace, /Template 0\.6 · Kernel 512-kernel\//);
    assert.match(bFace, /512 HANDSHAKE — BOUND AGREEMENT/);
    assert.doesNotMatch(bFace, /Template 0\.[0-9]/); // the incumbent names no template version on its face (declared gap)
    // No fallback: a headless bind whose consent cannot be read is refused by name, never re-routed.
    await assert.rejects(makeOfRecordGenerator()({ ...headless, agreement_context: { ...input.context, witnessing: undefined } as never }),
      /AGREEMENT_WITNESSING_UNKNOWN/);
  });
});

test("DETERMINISM on the headless bind path: 100 binds-renders of one record give one PDF hash", async () => {
  const input = await fixture(), hashes = new Set<string>();
  await withinBound(input, async () => {
    const snapshot = { record: input.record, history: [], terms: { door: "generated" as const, text: input.termsText }, agreement_context: input.context };
    for (let i = 0; i < 100; i++) hashes.add(sha((await generateOfRecordDocuments(snapshot)).pdf));
  });
  assert.equal(hashes.size, 1);
  assert.equal([...hashes][0], (await readFile(new URL("agreement-v0.6.golden.sha256", fixtures), "utf8")).split(" ")[0]);
});

test("DRESS: cream ground on every page, Fraunces embedded, hairline rules; the dress changes no word", async () => {
  const input = await fixture(), out = await renderCanonAgreementPdf(input);
  const path = join(work, "dress.pdf"); await writeFile(path, out.bytes);
  const fonts = execFileSync("pdffonts", [path], { encoding: "utf8" });
  assert.match(fonts, /Fraunces9pt-Regular/); assert.match(fonts, /Fraunces9pt-SemiBold/);
  assert.doesNotMatch(fonts.split("\n").slice(2).join("\n"), /\bno\s+no\b/); // every face embedded
  const pdf = await PDFDocument.load(out.bytes);
  for (const page of pdf.getPages()) {
    const contents = page.node.Contents()!;
    const items = contents instanceof PDFArray ? contents.asArray().map(x => pdf.context.lookup(x)) : [contents];
    const raw = items.map(s => s instanceof PDFRawStream ? (s.dict.get(PDFName.of("Filter"))
      ? inflateSync(Buffer.from(s.contents)) : Buffer.from(s.contents)).toString("latin1") : "").join("");
    assert.match(raw, /0\.95686\d* 0\.94509\d* 0\.91764\d* rg/); // #f4f1ea ground
    assert.match(raw, /0\.85098\d* 0\.82745\d* 0\.77647\d* RG/); // #d9d3c6 hairline
  }
  // Words untouched: the dressed render's plan equals the checked-in plan text, block for block.
  assert.equal(out.plan.blocks.map(b => `[${b.slot}]\n${b.text}`).join("\n\n") + "\n",
    await readFile(new URL("agreement-v0.6.golden.txt", fixtures), "utf8"));
  const edited = await scratchCanon({ presentation: s => s.replace('"ground": "#f4f1ea"', '"ground": "#ffffff"') });
  await assert.rejects(renderCanonAgreementPdf(input, "0.6", { canon: edited }), /AGREEMENT_CANON_DRIFT/);
});

test("NO-MODEL PATH: the rendering path imports nothing that could call a model, the network or the clock", async () => {
  for (const file of ["agreement-canon.ts", "agreement-template-registry.ts"]) {
    const source = await readFile(new URL(`../src/lib/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|\bDate\.now\s*\(|new Date\s*\(\s*\)|openai|anthropic|generative|completions|generateContent|https?:\/\//i, file);
  }
  const imports = (f: string) => readFile(new URL(`../src/lib/${f}`, import.meta.url), "utf8")
    .then(s => [...s.matchAll(/from "([^"]+)"/g)].map(m => m[1]));
  assert.deepEqual(await imports("agreement-canon.ts"), ["node:fs/promises", "node:url", "node:crypto", "pdf-lib", "@pdf-lib/fontkit", "@workspace/kernel-512"]);
  assert.deepEqual(await imports("agreement-template-registry.ts"), ["node:fs", "./agreement-documents", "./agreement-template", "./official-details", "./standing-capacities", "./agreement-canon"]);
});
