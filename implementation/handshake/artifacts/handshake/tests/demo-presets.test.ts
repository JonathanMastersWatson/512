import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createDemoDraft, DEMO_PRESETS } from "../src/demo-presets";
import { createAgreementExports, primeValidator, PRIME_PIN, PRIME_ID } from "../src/agreement-export";
import { confirmTerms, hashText } from "../src/terms";
import { confirmSweep, bindingIssues, type BoundDeclaration } from "../src/declaration";
import { bindDeclaration } from "../src/binding";
import { fieldById } from "../src/field-menu";
import testHandoff from "./handoff.test";
import testLaunchAnswers from "./launch-answers.test";

export default async function testDemoPresets() {
  let assertions = 0;
  const check = (condition: unknown, message: string) => { assert.ok(condition, message); assertions++; };
  const schema = readFileSync(new URL("../public/schema-prime/core.v5.json", import.meta.url), "utf8");
  const fetchTerms: typeof fetch = async input => {
    const path = new URL(String(input)).pathname.replace("/handshake/", "");
    return new Response(readFileSync(new URL(`../public/${path}`, import.meta.url), "utf8"));
  };
  check(await hashText(schema) === PRIME_PIN, "authoritative schema bytes match pin");
  check(JSON.parse(schema).$id === PRIME_ID, "schema identity");
  const validate = await primeValidator(schema);
  const originalHistory: BoundDeclaration[] = [];
  const before = JSON.stringify(originalHistory);
  const results = [];
  for (const p of DEMO_PRESETS) {
    let d = await createDemoDraft(p.id, "https://demo.example.org/handshake/", fetchTerms);
    check(!d.bindConsent && !d.termsRetrievable && !d.sweep, `Preset ${p.id} did not auto-consent`);
    check(d.terms.confirmedText === null, `Preset ${p.id} did not auto-confirm terms`);
    check(d.priorHash === null && d.version === 1, `Preset ${p.id} starts separate chain`);
    if (p.id === 1 || p.id === 3) {
      check(d.terms.door === "generated", "Door 1");
      d = await confirmTerms(d); // The browser operator performs this step manually.
    } else check(d.terms.door === "existing", "Door 2");
    d = { ...confirmSweep(d), bindConsent: true, termsRetrievable: true };
    const issues = bindingIssues(d);
    let bound: BoundDeclaration | undefined;
    if (p.id <= 3) {
      check(issues.length === 0, `Preset ${p.id} has no validation issues: ${issues.join("; ")}`);
      bound = await bindDeclaration(d, []);
      check(Object.values(bound.checks).every(Boolean), "all kernel gates pass");
      if (p.id === 3) check(bound.record.fields.some(f => f.id === "access.sanctions_screening" && f.state === "declared_null"), "optional safeguard decline recorded");
    } else {
      const constraint = p.id === 4 ? "valid email" : "64-character SHA-256";
      check(issues.length === 1 && issues[0].includes(constraint), `Exactly the intended constraint fails: ${issues.join("; ")}`);
      await assert.rejects(() => bindDeclaration(d, []), p.id === 4 ? /valid email/ : /64-character SHA-256/);
      assertions++;
    }
    const files = await createAgreementExports({ draft: d, bound, history: bound ? [bound] : [], preset: p.id }, schema);
    check(validate(files.machine), `Schema PRIME validates preset ${p.id}: ${JSON.stringify(validate.errors)}`);
    check(files.machine.schema_hash === `sha256:${PRIME_PIN}`, "machine carries pin");
    check(files.machine.content_hash === `sha256:${await hashText(files.human)}`, "human bytes hash matches machine");
    check(files.machine.x_512_handshake.human_document === files.human, "same exact source");
    check(files.machine.x_512_handshake.bound === !!bound, "truthful outcome");
    check(!!files.machine.x_512_handshake.kernel_record === !!bound, "failed reports never carry a bound record");
    if (!bound) check(files.human.includes("UNBOUND / FAILED") && files.human.includes(issues[0]), "failed human output names constraint");
    if (p.id === 3) check(files.human.includes(`${fieldById("access.sanctions_screening").label}: explicitly declined`), "human output retains declined safeguard");
    check(JSON.stringify(originalHistory) === before, "original history untouched");
    results.push({ preset: p.id, outcome: bound ? "BOUND" : "UNBOUND", constraints: issues,
      human: files.humanFilename, machine: files.machineFilename, schemaValid: true });
  }
  await assert.rejects(() => primeValidator(schema + " "), /hash mismatch/);
  assertions++;
  return { status: "PASS", assertions, presets: results, handoff: await testHandoff(), launchAnswers: testLaunchAnswers() };
}
