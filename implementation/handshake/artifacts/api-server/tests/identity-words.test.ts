import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, generateKeyPairSync } from "node:crypto";
import { fingerprintWords } from "../src/lib/fingerprint-words";
import { serviceIdentity } from "../src/lib/service-identity";
import { renderIdentityPage } from "../src/lib/identity-page";
import { GetHandshakeIdentityResponse } from "@workspace/api-zod";

const bytes = readFileSync(new URL("../assets/bip39-english.txt", import.meta.url));
const words = bytes.toString("utf8").trimEnd().split("\n");
test("official BIP-39 English wordlist embedded verbatim, 2048 words and exact byte hash", () => {
  assert.equal(bytes.length, 13116);
  assert.equal(words.length, 2048);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda");
  assert.equal(words[0], "abandon");
  assert.equal(words[2047], "zoo");
});
test("ZERO KEY vector: 66687aadf862bd77 -> grid duck problem valid cloth romance", () => {
  const fingerprint = createHash("sha256").update(Buffer.alloc(32)).digest("hex").slice(0, 16);
  assert.equal(fingerprint, "66687aadf862bd77");
  assert.deepEqual(fingerprintWords(fingerprint), ["grid", "duck", "problem", "valid", "cloth", "romance"]);
});
test("all 64 bits retained, big-endian order and two zero pad bits agree with independent bit-string implementation", () => {
  for (const hex of ["0000000000000000", "ffffffffffffffff", "8000000000000000", "0000000000000001",
    "66687aadf862bd77", "67889c559bf366ce"]) {
    const bits = [...Buffer.from(hex, "hex")].map(b => b.toString(2).padStart(8, "0")).join("") + "00";
    const expected = Array.from({ length: 6 }, (_, i) => words[parseInt(bits.slice(i * 11, i * 11 + 11), 2)]);
    assert.deepEqual(fingerprintWords(hex), expected);
  }
});
test("workspace fingerprint known words: guide eager betray dawn cushion grow", () => {
  assert.deepEqual(fingerprintWords("67889c559bf366ce"), ["guide", "eager", "betray", "dawn", "cushion", "grow"]);
});
test("malformed fingerprints fail explicitly", () => {
  for (const hex of ["", "0".repeat(15), "0".repeat(17), "ABCDEF0123456789", "zzzzzzzzzzzzzzzz"])
    assert.throws(() => fingerprintWords(hex), /Invalid/);
});
test("unprovisioned JSON words are null and HTML is honest without invented words", () => {
  const old = process.env.HANDSHAKE_RETURN_PRIVATE_KEY;
  try {
    delete process.env.HANDSHAKE_RETURN_PRIVATE_KEY;
    const identity = serviceIdentity();
    assert.equal(identity.fingerprint_words, null);
    assert.equal(GetHandshakeIdentityResponse.parse(identity).fingerprint_words, null);
    const html = renderIdentityPage(identity);
    assert.match(html, /Return key not provisioned/);
    assert.ok(!html.includes("<ol"));
  } finally {
    if (old === undefined) delete process.env.HANDSHAKE_RETURN_PRIVATE_KEY;
    else process.env.HANDSHAKE_RETURN_PRIVATE_KEY = old;
  }
});
test("provisioned JSON words match fingerprint; HTML contains each word and hex, never the private key", () => {
  const old = process.env.HANDSHAKE_RETURN_PRIVATE_KEY;
  const pem = generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  try {
    process.env.HANDSHAKE_RETURN_PRIVATE_KEY = pem;
    const identity = serviceIdentity();
    assert.equal(identity.fingerprint_words!.length, 6);
    assert.deepEqual(identity.fingerprint_words, fingerprintWords(identity.fingerprint!));
    assert.deepEqual(GetHandshakeIdentityResponse.parse(identity).fingerprint_words, identity.fingerprint_words);
    const html = renderIdentityPage(identity);
    for (const word of identity.fingerprint_words!) assert.ok(html.includes(`<li>${word}</li>`));
    assert.ok(html.includes(identity.fingerprint!));
    assert.ok(!html.includes(pem), "No private key in HTML");
    assert.ok(!JSON.stringify(identity).includes(pem), "No private key in JSON");
    assert.ok(!html.includes("<script") && !html.includes("<form"));
  } finally {
    if (old === undefined) delete process.env.HANDSHAKE_RETURN_PRIVATE_KEY;
    else process.env.HANDSHAKE_RETURN_PRIVATE_KEY = old;
  }
});
test("HTML escapes identity text", () => {
  const html = renderIdentityPage({ ...serviceIdentity(), service_display_name: '<script>alert("x")</script>' });
  assert.ok(!html.includes("<script"));
  assert.match(html, /&lt;script&gt;/);
});
