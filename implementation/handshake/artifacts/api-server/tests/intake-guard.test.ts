import { test } from "node:test";
import assert from "node:assert/strict";
import { hashCanonical } from "@workspace/kernel-512";
import { assertNoProtoKey, intakeGuard } from "../src/lib/intake-guard";
import { DeliveryError } from "../src/lib/handoff-auth";

// "Before" hashes were captured from the pristine tree at main 40bbb587,
// before the intake guard existed, by running the kernel's own hashCanonical
// over these exact payloads. The guard must not move any of them.
const BEFORE = {
  pair: "15a5ed9ae3a825a792cf7cf279607a6bb56b79f091487e1fd84981800b3b0da0",
  nested: "7c9c6f8500d04596e472f6fa3efe24aa332578c5677fbc4bac6f3a56ad84c334",
  arrays: "68160d14c4796fa40f0cd7272237119580f85af5440a2c6b5e07f3e0a5e7778c",
  unicode: "93b08d1b6cc4bd0ae764f2d5c0317121dd075364fa8ce8a11103ce14ba868417",
  numbers: "f3f80ccce09f0dec2d105a47cbe99158dd53648024214c47ac76ae95744a57cb",
  nulls: "dcf65ed0b6d4f0928ee0bff437459c665617f48201243e8e083fc875add9153c",
  empty: "3232586cd023c34b39feb5ba31617ccceb01f5b984c35034a83c4d5b7765f0ce",
  bindShaped: "b9d857366ea6e4e3ea753c5d5de70ed997341fd615775103b6fbf9e2b07e75ed",
} as const;

const pair = { action: "pay", amount: 100 };
// The reporter's construction: an own "__proto__" property via JSON.parse.
const pairWithProto = JSON.parse('{"action":"pay","amount":100,"__proto__":{"polluted":true}}') as unknown;

function assertRefused(value: unknown): void {
  assert.throws(
    () => assertNoProtoKey(value),
    (error: unknown) => {
      assert.ok(error instanceof DeliveryError, "refusal must be a DeliveryError, in the layer's idiom");
      assert.equal((error as DeliveryError).status, 422);
      assert.equal((error as DeliveryError).code, "HANDSHAKE_PROTO_KEY_REFUSED");
      assert.match((error as DeliveryError).message, /"__proto__"/, "the refusal names the key");
      return true;
    },
  );
}

test("reporter's pair: the clean object passes the guard and hashes exactly as before", async () => {
  assert.doesNotThrow(() => assertNoProtoKey(pair));
  assert.equal(await hashCanonical(pair), BEFORE.pair);
});

test("reporter's pair + __proto__: refused at intake, never a hash", async () => {
  // Why the guard exists: unguarded, the kernel hash cannot see the key —
  // the poisoned object hashes identically to the clean one.
  assert.equal(await hashCanonical(pairWithProto), BEFORE.pair);
  // With the guard, the refusal is thrown before any hashing of the body.
  assertRefused(pairWithProto);
});

test("__proto__ nested in an object is refused", () => {
  assertRefused(JSON.parse('{"outer":{"inner":{"__proto__":{"x":1}}}}'));
  assertRefused({ level1: { level2: JSON.parse('{"__proto__":null}') } });
});

test("__proto__ inside an array element is refused", () => {
  assertRefused(JSON.parse('{"items":[{"ok":1},{"__proto__":{"x":1}}]}'));
  assertRefused([1, "two", JSON.parse('{"__proto__":{}}')]);
});

test("middleware: a clean body passes to next; a poisoned body hands next the refusal", () => {
  const calls: unknown[] = [];
  const next = (error?: unknown) => { calls.push(error ?? null); };
  intakeGuard({ body: pair } as never, {} as never, next as never);
  assert.deepEqual(calls, [null]);
  calls.length = 0;
  intakeGuard({ body: pairWithProto } as never, {} as never, next as never);
  assert.equal(calls.length, 1);
  assert.ok(calls[0] instanceof DeliveryError);
  assert.equal((calls[0] as DeliveryError).code, "HANDSHAKE_PROTO_KEY_REFUSED");
});

test("stability sweep: ordinary payloads pass the guard and hash identically before/after", async () => {
  const sweep: Record<keyof typeof BEFORE, unknown> = {
    pair,
    nested: { a: { b: { c: [1, 2, { d: "deep" }] } }, list: [{ x: 1 }, { y: [true, null] }] },
    arrays: [1, "two", 3.5, null, false, [], {}],
    unicode: { text: "héllo — ünïcode ✓ 日本語", emoji: "🔒", combining: "e\u0301" },
    numbers: { zero: 0, neg: -42, float: 3.14159, big: 9007199254740991, exp: 1e21, small: 0.000001 },
    nulls: { a: null, b: [null, { c: null }] },
    empty: { obj: {}, arr: [], str: "" },
    bindShaped: {
      schema: "512.bind-record/1", kernel_version: "1.4.0", bound_at: "2026-12-24T00:00:00.000Z",
      prior_record_hash: null,
      fields: [
        { id: "entity.name", type: "text", state: "declared_value", value: "Verified Exchange Inc." },
        { id: "terms.hash", type: "identifier-with-verification-class", state: "declared_value",
          value: { identifier: "a".repeat(64), verification_class: "self_asserted" } },
        { id: "metric.volume", type: "metric-with-as-of-date", state: "declared_value",
          value: { value: 12.5, unit: "count", as_of_date: "2026-12-01" } },
        { id: "optional.note", type: "text", state: "declared_null", value: null },
      ],
      attestations: { fixed: { prior_records: "x", versioning: "y", failure_behavior: "z" }, change_notice_reference: "" },
      terms_references: [],
    },
  };
  for (const [name, value] of Object.entries(sweep)) {
    assert.doesNotThrow(() => assertNoProtoKey(value), `${name} must pass the guard`);
    assert.equal(await hashCanonical(value), BEFORE[name as keyof typeof BEFORE], `${name} hash must not move`);
  }
});
