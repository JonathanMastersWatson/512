import type { BoundDeclaration } from "./declaration";
import type { HandshakeStatus } from "@workspace/api-client-react";

export type Delivery = { token: string; id?: string; handoff?: string; demo?: boolean };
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
let pickup: { handoff: string; promise: Promise<{ handoff_id: string; delivery_id: string; answers: Record<string, string> } | undefined> } | undefined;
export function prepareLaunch() {
  const handoff = new URLSearchParams(location.search).get("handoff");
  if (!handoff) return Promise.resolve(undefined);
  if (pickup?.handoff === handoff) return pickup.promise; // StrictMode shares one exchange.
  const token = new URLSearchParams((location.hash ?? "").replace(/^#/, "")).get("pickup_token");
  // Remove capabilities before any async work; they never become query parameters.
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  const promise = pickupLaunch(handoff, token);
  pickup = { handoff, promise };
  return promise;
}
async function pickupLaunch(handoff: string, token: string | null) {
  if (!token) {
    const saved = JSON.parse(sessionStorage.getItem(LAUNCH) ?? "null") as Delivery | null;
    if (saved?.handoff === handoff) return undefined; // Reload uses locally edited draft, not another pickup.
    throw new Error("No carried answers arrived.");
  }
  // A new pickup must not inherit an earlier session's answers or consent.
  const response = await fetch(`/api/handshake/handoffs/${encodeURIComponent(handoff)}/pickup`, {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pickup_token: token }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Verified launch unavailable.");
  sessionStorage.setItem(LAUNCH, JSON.stringify({ token: result.access_token, handoff, id: result.delivery_id }));
  return result as { handoff_id: string; delivery_id: string; answers: Record<string, string> };
}
export async function completeBound(bound: BoundDeclaration, history: BoundDeclaration[], standalone = false) {
  let d = deliveryFor(bound.record.record_hash);
  if (!d) {
    const launched = !standalone && JSON.parse(sessionStorage.getItem(LAUNCH) ?? "null") as Delivery | null;
    // Only a launch actually present on this URL can authorize the current completion.
    const handoff = new URLSearchParams(location.search).get("handoff");
    d = launched && handoff && handoff === launched.handoff ? launched : { token: newCapability(), ...(standalone ? { demo: true } : {}) };
    save(bound.record.record_hash, d);
  }
  const result = await request("completions", {
    access_token: d.token, ...(d.handoff ? { handoff_id: d.handoff } : {}),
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
