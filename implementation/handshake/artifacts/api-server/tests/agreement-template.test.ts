import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { CORE_FIELDS, FIXED_ATTESTATIONS, validateBindRecord, verifyBindRecordHash } from "@workspace/kernel-512";
import { digest, verifyLaunch } from "../src/lib/handoff-auth";
import { generateDocuments } from "../src/lib/agreement-documents";
import { AGREEMENT_SECTIONS, METRIC_UNITS } from "../src/lib/agreement-template-fields";
import { planAgreement, renderAgreementPdf, formatTemplateField, type AgreementRenderInput } from "../src/lib/agreement-template";
import { AGREEMENT_TEMPLATE_REGISTRY, ofRecordTemplate, requireBindingTemplate, generateOfRecordDocuments } from "../src/lib/agreement-template-registry";

const base = new URL("./fixtures/", import.meta.url);
const fixture = async (): Promise<AgreementRenderInput> => JSON.parse(await readFile(new URL("agreement-826204a4.json", base), "utf8"));
const fixedIds = () => [...AGREEMENT_SECTIONS.flatMap(s => s.fields.map(([id]) => id)), "terms.version", "terms.reference_uri"];
const work = await mkdtemp(join(tmpdir(), "agreement-template-"));
async function extract(bytes: Buffer, name: string) {
  const path = join(work, `${name}.pdf`);
  await writeFile(path, bytes);
  return execFileSync("pdftotext", ["-layout", path, "-"], { encoding: "utf8" });
}
test("golden: actual 826204a4 bound record is intact and new PDF matches checked-in golden bytes", async () => {
  const input = await fixture();
  assert.equal(input.record.record_hash, "842d0cfebccd7a7fe180d10715291976598386d9406c113a3f7889fb53fd8929");
  assert.equal((await validateBindRecord(input.record)).ok, true);
  assert.equal(await verifyBindRecordHash(input.record), true);
  const output = await renderAgreementPdf(input);
  assert.deepEqual(output.bytes, await readFile(new URL("agreement-v0.3.golden.pdf", base)));
  assert.equal(`${output.sha256}  agreement-v0.3.golden.pdf\n`, await readFile(new URL("agreement-v0.3.golden.sha256", base), "utf8"));
  assert.equal(output.plan.blocks.map(b => `[${b.slot}]\n${b.text}`).join("\n\n") + "\n",
    await readFile(new URL("agreement-v0.3.golden.txt", base), "utf8"));
  assert.deepEqual(output.fallbacks, ["channel_name: using artifact_name", "account_name: using accountable_party"]);
});
test("determinism: 100 complete PDF renders have one SHA-256, no wall clock input", async () => {
  const input = await fixture(), hashes = new Set<string>();
  for (let i = 0; i < 100; i++) hashes.add((await renderAgreementPdf(input)).sha256);
  assert.equal(hashes.size, 1);
  assert.equal([...hashes][0], (await readFile(new URL("agreement-v0.3.golden.sha256", base), "utf8")).split(" ")[0]);
});
test("slot isolation: changing one non-repeated answer changes only its plan slot and PDF text line", async () => {
  const input = await fixture(), changed = structuredClone(input);
  // Renderer-only fixture mutation: not a new valid bind, no hash is recalculated or filed.
  changed.record.fields.find(f => f.id === "support.coverage_hours")!.value = "ISOLATED SLOT";
  const before = planAgreement(input), after = planAgreement(changed);
  assert.deepEqual(before.blocks.flatMap((b, i) => b.text === after.blocks[i].text ? [] : [b.slot]), ["support.coverage_hours"]);
  const a = (await extract((await renderAgreementPdf(input)).bytes, "isolation-a")).split("\n");
  const b = (await extract((await renderAgreementPdf(changed)).bytes, "isolation-b")).split("\n");
  assert.equal(a.length, b.length);
  assert.equal(a.filter((line, i) => line !== b[i]).length, 1);
  assert.match(b.find((line, i) => line !== a[i])!, /Coverage hours: ISOLATED SLOT/);
});
test("decline coverage: every DEEP decline has its fixed slot; 37 mapped fields in = out", async () => {
  const input = await fixture();
  const deep = new Set(CORE_FIELDS.filter(f => f.tier === "DEEP").map(f => f.id));
  for (const f of input.record.fields) if (deep.has(f.id)) { f.state = "declared_null"; f.value = null; }
  const plan = planAgreement(input), ids = plan.blocks.flatMap(b => b.fieldIds ?? []);
  assert.equal(ids.length, 37); assert.equal(new Set(ids).size, 37);
  assert.deepEqual(new Set(ids), new Set(fixedIds()));
  assert.deepEqual(new Set(ids), new Set(CORE_FIELDS.map(f => f.id).filter(id => !["entity.human_contact", "terms.hash"].includes(id))));
  let declined = 0;
  for (const section of AGREEMENT_SECTIONS) for (const [id, label] of section.fields) if (deep.has(id)) {
    assert.equal(plan.blocks.find(b => b.slot === id)?.text, `${label}: Not stated.`);
    declined++;
  }
  const text = await extract((await renderAgreementPdf(input)).bytes, "declined");
  const sectionText = text.slice(text.indexOf("1 ACCOUNTABILITY"),text.indexOf("7 BINDING"));
  assert.equal((sectionText.match(/Not stated\./g) ?? []).length, declined);
  assert.doesNotMatch(text, /Decline to answer|entity\.human_contact|terms\.hash/);
});
test("fixed field map wins over record order and missing fields cannot vanish", async () => {
  const input = await fixture(), original = planAgreement(input);
  input.record.fields.reverse();
  assert.deepEqual(planAgreement(input), original);
  input.record.fields = input.record.fields.filter(f => f.id !== "support.status_page_url");
  assert.equal(planAgreement(input).blocks.find(b => b.slot === "support.status_page_url")?.text, "Status page address: Not stated.");
});
test("metric units, dates and punctuation are fixed by the field map, never claim-supplied units", () => {
  for (const [id, unit] of Object.entries(METRIC_UNITS))
    assert.equal(formatTemplateField({id,state:"declared_value",value:{value:3.5,unit:"not-the-unit",as_of_date:"2026-11-15"}},id,"Period"),
      `Period: 3.5 ${unit} (as of 2026-11-15).`);
});
test("identifier classes are mechanical; declines stay Not stated; absent required evidence refuses explicitly", () => {
  const id = "rights.chain_of_title_hash";
  for (const [verification_class, phrase] of [
    ["self_asserted", "self-asserted"], ["verifiable", "checkable at publisher:proof"], ["verified", "verified against publisher:proof"],
  ] as const)
    assert.equal(formatTemplateField({id,state:"declared_value",value:{identifier:"VERBATIM",verification_class,evidence_ref:"publisher:proof"}},id,"Title"),
      `Title: VERBATIM — ${phrase}.`);
  for (const id of ["entity.registration_number","identity.lei","identity.duns","entity.business_license"])
    assert.equal(formatTemplateField({id,state:"declared_null",value:null},id,"Identifier"),"Identifier: Not stated.");
  assert.throws(() => formatTemplateField({id,state:"declared_value",value:{identifier:"V",verification_class:"verifiable"}},id,"Title"),
    /AGREEMENT_INPUT_MISSING.*evidence_ref/);
  assert.throws(() => formatTemplateField({id:"entity.registration_number",state:"declared_value",value:{
    verification_class:"verified",verification_claim:"verified_without_retention",evidence_ref:"publisher:proof",
  }},"entity.registration_number","Identifier"),/AGREEMENT_IDENTIFIER_VALUE_NOT_RETAINED/);
});
test("fixed attestation wording and consent evidence are verbatim and in the specified order", async () => {
  const input = await fixture(), plan = planAgreement(input);
  for (const fixed of FIXED_ATTESTATIONS)
    assert.equal(plan.blocks.find(b => b.slot === `attestation.${fixed.id}`)?.text, fixed.statement);
  assert.equal(plan.blocks.find(b => b.slot === "consent_text")?.text,input.context.consent.consent_text);
  assert.equal(plan.blocks.find(b => b.slot === "consented_by")?.text,`Consented by: ${input.context.consent.consented_by}`);
  assert.deepEqual(plan.blocks.filter(b => b.heading).map(b => b.text),[
    "512 AGREEMENT","THE PARTIES","1 ACCOUNTABILITY","2 PARTICIPATION","3 EXIT","4 TERMS",
    "5 CHANGE NOTICE","6 HUMAN ESCALATION","7 BINDING","TERMS — EXACT TEXT","RETURN RECEIPT",
  ]);
  assert.deepEqual(plan.blocks.filter(b => b.slot.startsWith("receipt.")).map(b => b.slot.slice(8)),
    ["declaration_hash","terms_hash","bound_at","worksheet_ref","kernel_checksum","pinned_kernel_version"]);
});
test("exact terms string and embedded UTF-8 bytes match their recorded hash; modified terms refuse", async () => {
  const input = await fixture(), rendered = await renderAgreementPdf(input);
  assert.equal(rendered.plan.blocks.find(b => b.slot === "terms_exact")?.text,input.termsText);
  const path = join(work,"terms.pdf"), out = join(work,"terms-exact.txt");
  await writeFile(path,rendered.bytes);
  execFileSync("pdfdetach",["-save","1","-o",out,path]);
  const bytes = await readFile(out);
  assert.deepEqual(bytes,Buffer.from(input.termsText,"utf8"));
  assert.equal(digest(bytes),input.record.attestations.onboarding.terms_hash);
  await assert.rejects(renderAgreementPdf({...input,termsText:input.termsText+"\n"}),/AGREEMENT_TERMS_HASH_MISMATCH/);
});
test("metadata dates are bound_at and identity/footer are on every actual page", async () => {
  const input = await fixture(), output = await renderAgreementPdf(input);
  const pdf = await PDFDocument.load(output.bytes,{updateMetadata:false});
  assert.equal(pdf.getCreationDate()?.toISOString(),input.record.bound_at.replace(/\.\d{3}Z$/,".000Z"));
  assert.equal(pdf.getModificationDate()?.toISOString(),pdf.getCreationDate()?.toISOString());
  const pages = (await extract(output.bytes,"footer")).split("\f").filter(s => s.trim());
  assert.equal(pages.length,pdf.getPageCount());
  assert.match(pages[0],/Channel:.*Account:/s);
  pages.forEach((page,i) => {
    assert.ok(page.includes(input.record.record_hash.slice(0,16)));
    assert.ok(page.includes(`page ${i+1} of ${pages.length}`));
    assert.ok(page.includes(output.plan.channel));
    assert.ok(page.includes(output.plan.account));
  });
});
test("identity slots are independent of artifact/party, each absent-name fallback is reported", async () => {
  const input = await fixture();
  input.context.channel_name = "Exact channel";
  input.context.account_name = "Exact account";
  const plan = planAgreement(input);
  assert.deepEqual(plan.fallbacks,[]);
  assert.equal(plan.blocks.find(b => b.slot === "identity")?.text,
    `Channel: Exact channel · Account: Exact account · Declaration fingerprint: ${input.record.record_hash}`);
  delete input.context.account_name;
  assert.deepEqual(planAgreement(input).fallbacks,["account_name: using accountable_party"]);
});
test("preserved consent is verbatim; immutable evidence and identity are explicit additional render inputs", async () => {
  const input = await fixture(), other = structuredClone(input);
  other.context.consent.consent_text = "  Exact publisher wording.\nSecond line.  ";
  assert.equal(planAgreement(other).blocks.find(b=>b.slot==="consent_text")?.text,other.context.consent.consent_text);
  other.context.account_name = "Different signed account";
  assert.equal(other.record.record_hash,input.record.record_hash);
  assert.notEqual((await renderAgreementPdf(input)).sha256,(await renderAgreementPdf(other)).sha256);
});
test("witnessed and unknown witnessing states REFUSE; missing or mismatched consent never invented", async () => {
  const input = await fixture();
  for (const witnessing of ["witnessed","unknown",undefined])
    await assert.rejects(renderAgreementPdf({...input,context:{...input.context,witnessing} as never}),
      /AGREEMENT_WITNESSED_TEMPLATE_UNAVAILABLE/);
  await assert.rejects(renderAgreementPdf({...input,context:{...input.context,consent:undefined} as never}),
    /AGREEMENT_CONSENT_EVIDENCE_MISSING/);
  await assert.rejects(renderAgreementPdf({...input,context:{...input.context,consent:{...input.context.consent,consented_at:"2000-01-01T00:00:00Z"}}}),
    /AGREEMENT_CONSENT_EVIDENCE_MISMATCH/);
});
test("strict launch verifier accepts only the two new string claims, still refuses unrelated claims", () => {
  const keys = generateKeyPairSync("ed25519"), key = keys.publicKey.export({format:"jwk"}).x!;
  const handoff_id = randomUUID(), now = 1700000000, origin = "https://prime.example";
  const claims = {handoff_id,return_destination:`${origin}/api/vex/worksheet/handoffs/${handoff_id}/return`,
    aud:"512-handshake",iat:now,exp:now+1800,jti:randomUUID(),channel_name:"Channel",account_name:"Account"};
  const envelope = (c:object) => {
    const h = Buffer.from(JSON.stringify({alg:"EdDSA",typ:"VEX-LAUNCH",kid:"vex-prime-launch-1"})).toString("base64url");
    const p = Buffer.from(JSON.stringify(c)).toString("base64url");
    return `${h}.${p}.${sign(null,Buffer.from(`${h}.${p}`),keys.privateKey).toString("base64url")}`;
  };
  assert.equal(verifyLaunch(envelope(claims),{key,origin,now}).channel_name,"Channel");
  assert.equal(verifyLaunch(envelope(claims),{key,origin,now}).account_name,"Account");
  for (const changed of [{...claims,extra_name:"NO"},{...claims,channel_name:12},{...claims,account_name:null}])
    assert.throws(() => verifyLaunch(envelope(changed),{key,origin,now}),/Invalid, expired or substituted/);
});
test("review registry: 0.3 superseded as candidate (never of record), not selectable; incumbent OF RECORD unchanged", () => {
  assert.equal(ofRecordTemplate().version,"incumbent");
  assert.equal(requireBindingTemplate("incumbent").status,"OF RECORD");
  const candidate = AGREEMENT_TEMPLATE_REGISTRY.find(t => t.version === "0.3")!;
  assert.equal(candidate.status,"SUPERSEDED");
  assert.deepEqual(candidate.legal_review,{state:"DEFERRED",required_before:"go-live",reviewer:null,date:null,outcome:null});
  assert.throws(() => requireBindingTemplate("0.3"),/AGREEMENT_TEMPLATE_REVIEW_REQUIRED/);
  assert.equal(Object.isFrozen(candidate.legal_review),true);
});
test("bind gate delegates unchanged to incumbent renderer; JSON bytes, PDF bytes and record hashes unchanged", async () => {
  const input = await fixture();
  // Existing validateSnapshot legitimately enforces a 24-hour delivery window.
  // Use the original recorded bind instant as the validation clock for this historical-only comparison.
  const originalNow = Date.now;
  Date.now = () => Date.parse(input.record.bound_at)+1000;
  try {
    const snapshot = {record:input.record,history:[],terms:{door:"generated" as const,text:input.termsText}};
    const original = await generateDocuments(snapshot), gated = await generateOfRecordDocuments(snapshot);
    assert.deepEqual(gated.json,original.json); assert.deepEqual(gated.pdf,original.pdf);
    assert.deepEqual(gated.receipt,original.receipt);
    assert.equal(input.record.record_hash,"842d0cfebccd7a7fe180d10715291976598386d9406c113a3f7889fb53fd8929");
  } finally { Date.now = originalNow; }
});
test("no-model path: template imports are explicit and contain no model/network/clock API", async () => {
  const source = await readFile(new URL("../src/lib/agreement-template.ts",import.meta.url),"utf8");
  assert.doesNotMatch(source,/\bfetch\s*\(|\bDate\.now\s*\(|new Date\s*\(\s*\)|openai|anthropic|generative|completions|generateContent/i);
  const imports = [...source.matchAll(/from "([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(imports,["node:fs/promises","node:url","node:crypto","pdf-lib","@pdf-lib/fontkit",
    "@workspace/kernel-512","./agreement-template-fields"]);
});
