import type { serviceIdentity } from "./service-identity";

const escape = (text: string) => text.replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderIdentityPage(identity: ReturnType<typeof serviceIdentity>) {
  const provisioned = identity.key_state === "provisioned" && identity.fingerprint_words;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(identity.service_display_name)} — Public identity</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f2eb;color:#173d3e;font-family:system-ui,sans-serif}
main{max-width:1020px;margin:0 auto;padding:72px 32px}header{border-bottom:1px solid #ccd4cf;padding-bottom:28px}
h1{font-family:Georgia,serif;font-size:32px;margin:0 0 12px}.label{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#526a68}
h2{font-size:20px;font-weight:500;margin:36px 0 12px}p{line-height:1.6;color:#526a68}
ol{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:28px 0}
li{background:#fffdf8;border:1px solid #cbd3cd;border-radius:4px;padding:28px 18px;font-size:36px;font-weight:600;overflow-wrap:anywhere}
code{display:block;font-size:20px;letter-spacing:.08em;overflow-wrap:anywhere;color:#173d3e}.hex{margin-top:36px}
footer{margin-top:48px;border-top:1px solid #ccd4cf;padding-top:20px;font-size:13px;color:#526a68}
@media(max-width:600px){main{padding:36px 20px}ol{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}li{font-size:28px;padding:22px 14px}}
</style></head><body><main><header><div class="label">Public service identity</div>
<h1>${escape(identity.service_display_name)}</h1></header>
${provisioned ? `<h2>Compare these six words with the platform’s tiles.</h2>
<p>They identify this service’s return-signing public key. All six words must match, in order.</p>
<ol aria-label="Public-key fingerprint words">${identity.fingerprint_words!.map(word => `<li>${escape(word)}</li>`).join("")}</ol>
<div class="hex"><p class="label">Hex fingerprint</p><code>${escape(identity.fingerprint!)}</code></div>`
    : `<h2>${identity.key_state === "invalid" ? "Return key unavailable" : "Return key not provisioned"}</h2>
<p>No fingerprint words are available. Do not treat this page as a confirmed connection.</p>`}
<footer>Read-only identity · ${escape(identity.return_key_id)}</footer></main></body></html>`;
}
