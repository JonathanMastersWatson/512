import type { BoundDeclaration } from "./declaration";
import type { HandshakeStatus } from "@workspace/api-client-react";

export type Delivery = { token: string; id?: string; envelope?: string; demo?: boolean };
const KEY = "512-handshake-deliveries-v1";
const LAUNCH = "512-handshake-launch-v1";
export function newCapability() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
const demos: Record<string, Delivery> = {};
function all(): Record<string, Delivery> { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); }
export function deliveryFor(hash: string): Delivery | undefined { return demos[hash] ?? all()[hash]; }
function save(hash: string, d: Delivery) {
  if (d.demo) { demos[hash] = d; return; }
  localStorage.setItem(KEY, JSON.stringify({ ...all(), [hash]: d }));
}
async function request(path: string, data?: unknown, token?: string): Promise<HandshakeStatus> {
  const response = await fetch(`/api/handshake/${path}`, {
    method: data === undefined ? "GET" : "POST",
    headers: { ...(data === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? `Handshake service returned HTTP ${response.status}.`);
  return body;
}
export async function prepareLaunch() {
  const params = new URLSearchParams(location.search), envelope = params.get("launch_envelope");
  if (!envelope) return;
  const previous = JSON.parse(sessionStorage.getItem(LAUNCH) ?? "null") as Delivery | null;
  const d: Delivery = previous?.envelope === envelope ? previous : { token: newCapability(), envelope };
  // Persist before the request so an interrupted response can be retried idempotently.
  sessionStorage.setItem(LAUNCH, JSON.stringify(d));
  const result = await request("launch", { launch_envelope: envelope, access_token: d.token });
  sessionStorage.setItem(LAUNCH, JSON.stringify({ ...d, id: result.delivery_id }));
  return result;
}
export async function completeBound(bound: BoundDeclaration, history: BoundDeclaration[], standalone = false) {
  let d = deliveryFor(bound.record.record_hash);
  if (!d) {
    const launched = !standalone && JSON.parse(sessionStorage.getItem(LAUNCH) ?? "null") as Delivery | null;
    // Only a launch actually present on this URL can authorize the current completion.
    const envelope = new URLSearchParams(location.search).get("launch_envelope");
    d = launched && envelope === launched.envelope ? launched : { token: newCapability(), ...(standalone ? { demo: true } : {}) };
    save(bound.record.record_hash, d);
  }
  const result = await request("completions", {
    access_token: d.token, ...(d.envelope ? { launch_envelope: d.envelope } : {}),
    snapshot: { record: bound.record, history: history.map(b => b.record),
      terms: { door: bound.terms.door, text: bound.terms.confirmedText ?? bound.terms.text } },
  });
  save(bound.record.record_hash, { ...d, id: result.delivery_id });
  return result;
}
export function getDelivery(hash: string) {
  const d = deliveryFor(hash);
  if (!d?.id) throw new Error("Stored delivery reference is unavailable.");
  return request(`deliveries/${d.id}`, undefined, d.token);
}
export function retryDelivery(hash: string) {
  const d = deliveryFor(hash);
  if (!d?.id) throw new Error("Stored delivery reference is unavailable.");
  return request(`deliveries/${d.id}/retry`, {}, d.token);
}
export async function downloadAgreement(hash: string, kind: "pdf" | "json") {
  const d = deliveryFor(hash);
  if (!d?.id) throw new Error("Stored document reference is unavailable.");
  const response = await fetch(`/api/handshake/deliveries/${d.id}/artifacts/${kind}`, { headers: { Authorization: `Bearer ${d.token}` } });
  if (!response.ok) throw new Error(`Stored ${kind.toUpperCase()} download failed (${response.status}).`);
  const url = URL.createObjectURL(await response.blob()), a = document.createElement("a");
  a.href = url; a.download = `512-agreement-${hash}.${kind}`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
