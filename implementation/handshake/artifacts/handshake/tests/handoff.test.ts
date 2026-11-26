import assert from "node:assert/strict";
import { completeBound, prepareLaunch, getDelivery, downloadAgreement } from "../src/handoff";
import { fixtureDraft, consent } from "./handshake.test";
import { bindDeclaration } from "../src/binding";

export default async function testHandoff() {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  const replace = (key: string, value: unknown) => {
    if (!originals.has(key)) originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  };
  const storage = () => {
    const map = new Map<string,string>();
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string,v: string) => { map.set(k,v); } };
  };
  const local = storage(), session = storage();
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  let assertions = 0;
  const check = (value: unknown) => { assert.ok(value); assertions++; };
  replace("localStorage", local); replace("sessionStorage", session);
  replace("location", { search: "" });
  replace("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Response.json({ delivery_id: "33333333-3333-4333-8333-333333333333", access_token: "C".repeat(43), answers: { accountable_party: "Carried" }, state: "local", message: "Standalone", artifacts: [] });
  });
  try {
    const bound = await bindDeclaration(consent(await fixtureDraft()), []);
    await completeBound(bound, [bound]);
    const body = JSON.parse(calls[0].init!.body as string);
    check(!body.launch_envelope);
    check(body.access_token.length === 43);
    assert.deepEqual(body.snapshot.record, JSON.parse(JSON.stringify(bound.record))); assertions++;
    check(local.getItem("512-handshake-local-v1") === null);
    await getDelivery(bound.record.record_hash);
    check(new Headers(calls.at(-1)!.init?.headers).get("Authorization") === `Bearer ${body.access_token}`);
    const beforeRetiredLaunch = calls.length;
    replace("location", { search: "?launch_envelope=synthetic-envelope&prefill_name=Ignored&prefill_email=ignored%40example.org" });
    await prepareLaunch();
    check(calls.length === beforeRetiredLaunch);
    replace("location", { search: "?handoff=test", hash: `#pickup_token=${"R".repeat(43)}`, pathname: "/" });
    let replaced = "";
    replace("history", { replaceState: (_a: unknown, _b: string, url: string) => { replaced = url; } });
    const carried = await prepareLaunch();
    check(JSON.parse(calls.at(-1)!.init!.body as string).pickup_token === "R".repeat(43));
    check(replaced === "/?handoff=test");
    check(carried?.answers.accountable_party === "Carried");
    const beforeRepeat = calls.length;
    await prepareLaunch();
    check(calls.length === beforeRepeat);
    const carriedBound = await bindDeclaration(consent(await fixtureDraft()), []);
    // Remove only this test's previous standalone delivery so completion chooses the new launch.
    local.setItem("512-handshake-deliveries-v1", "{}");
    await completeBound(carriedBound, [carriedBound]);
    const carriedBody = JSON.parse(calls.at(-1)!.init!.body as string);
    check(carriedBody.handoff_id === "test" && carriedBody.access_token === "C".repeat(43));
    check(!carriedBody.launch_envelope && !carriedBody.pickup_token && !carriedBody.handoff_ref);
    replace("location", { search: "?handoff=missing", hash: "" });
    await assert.rejects(prepareLaunch(), /No carried answers/); assertions++;
    const storedBeforeDemo = local.getItem("512-handshake-deliveries-v1");
    const demoBound = await bindDeclaration(consent(await fixtureDraft()), []);
    await completeBound(demoBound, [demoBound], true);
    check(!JSON.parse(calls.at(-1)!.init!.body as string).launch_envelope);
    check(local.getItem("512-handshake-deliveries-v1") === storedBeforeDemo);
    replace("fetch", async () => Response.json({ error: "Unavailable" }, { status: 503 }));
    await assert.rejects(downloadAgreement(carriedBound.record.record_hash, "pdf"), /503/); assertions++;
    return { status: "PASS", assertions, coverage: "Frontend protocol, capabilities, demo isolation and honest download failure; no real VEX launch" };
  } finally {
    for (const [key, descriptor] of [...originals].reverse()) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}
