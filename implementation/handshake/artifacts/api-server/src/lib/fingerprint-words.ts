import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Official bitcoin/bips bip-0039/english.txt, embedded verbatim; no runtime fetch.
const bundled = import.meta.url.endsWith("/index.mjs");
const bytes = readFileSync(new URL(bundled ? "./assets/bip39-english.txt" : "../../assets/bip39-english.txt", import.meta.url));
if (createHash("sha256").update(bytes).digest("hex") !== "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda")
  throw new Error("Embedded BIP-39 English wordlist integrity check failed.");
const words = bytes.toString("utf8").trimEnd().split("\n");
if (words.length !== 2048) throw new Error("Embedded BIP-39 English wordlist must contain 2048 words.");

/** Operator's 64-bit fingerprint + two zero bits, not a BIP-39 wallet mnemonic. */
export function fingerprintWords(fingerprint: string): string[] {
  if (!/^[a-f0-9]{16}$/.test(fingerprint)) throw new Error("Invalid public-key fingerprint.");
  const value = BigInt(`0x${fingerprint}`) << 2n;
  return Array.from({ length: 6 }, (_, i) => words[Number((value >> BigInt(55 - i * 11)) & 2047n)]);
}
