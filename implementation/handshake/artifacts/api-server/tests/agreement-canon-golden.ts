/** Explicit, offline golden generator for the canon template. Never called by bind or ordinary tests. */
import { readFile, writeFile } from "node:fs/promises";
import { renderCanonAgreementPdf, type CanonRenderInput } from "../src/lib/agreement-canon";
if (process.argv[2] !== "--write-golden") throw new Error("Pass --write-golden to deliberately establish the v0.5 golden.");
const base = new URL("./fixtures/", import.meta.url);
const input = JSON.parse(await readFile(new URL("agreement-826204a4.json", base), "utf8")) as CanonRenderInput;
const output = await renderCanonAgreementPdf(input, "0.5");
await writeFile(new URL("agreement-v0.5.golden.pdf", base), output.bytes);
await writeFile(new URL("agreement-v0.5.golden.txt", base), output.plan.blocks.map(b => `[${b.slot}]\n${b.text}`).join("\n\n") + "\n");
await writeFile(new URL("agreement-v0.5.golden.sha256", base), `${output.sha256}  agreement-v0.5.golden.pdf\n`);
process.stdout.write(JSON.stringify({ sha256: output.sha256, bytes: output.bytes.length, fallbacks: output.fallbacks }) + "\n");
