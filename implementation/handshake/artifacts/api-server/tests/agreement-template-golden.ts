/** Explicit, offline demonstration generator. Never called by bind or ordinary tests. */
import { readFile, writeFile } from "node:fs/promises";
import { renderAgreementPdf, type AgreementRenderInput } from "../src/lib/agreement-template";
if (process.argv[2] !== "--write-golden") throw new Error("Pass --write-golden to deliberately establish the review candidate.");
const base = new URL("./fixtures/", import.meta.url);
const input = JSON.parse(await readFile(new URL("agreement-826204a4.json", base), "utf8")) as AgreementRenderInput;
const output = await renderAgreementPdf(input);
await writeFile(new URL("agreement-v0.3.golden.pdf", base), output.bytes);
await writeFile(new URL("agreement-v0.3.golden.txt", base), output.plan.blocks.map(b => `[${b.slot}]\n${b.text}`).join("\n\n") + "\n");
await writeFile(new URL("agreement-v0.3.golden.sha256", base), `${output.sha256}  agreement-v0.3.golden.pdf\n`);
process.stdout.write(JSON.stringify({sha256:output.sha256,bytes:output.bytes.length,fallbacks:output.fallbacks})+"\n");
