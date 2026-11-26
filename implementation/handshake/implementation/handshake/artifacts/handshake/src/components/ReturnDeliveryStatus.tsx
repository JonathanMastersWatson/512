import { useEffect, useState } from "react";
import type { BoundDeclaration } from "../declaration";
import type { HandshakeStatus } from "@workspace/api-client-react";
import { completeBound, deliveryFor, downloadAgreement, getDelivery, retryDelivery } from "../handoff";

export function ReturnDeliveryStatus({ bound, history, initialStatus, standalone }: {
  bound: BoundDeclaration; history: BoundDeclaration[]; initialStatus?: HandshakeStatus;
  standalone: boolean;
}) {
  const hash = bound.record.record_hash;
  const [status, setStatus] = useState<HandshakeStatus | undefined>(initialStatus);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (initialStatus) setStatus(initialStatus); }, [initialStatus]);
  useEffect(() => {
    let live = true;
    const refresh = () => {
      if (!deliveryFor(hash)?.id) return;
      getDelivery(hash).then(s => { if (live) { setStatus(s); setError(""); } })
        .catch(e => { if (live) setError(String(e.message)); });
    };
    refresh(); const timer = setInterval(refresh, 4000);
    return () => { live = false; clearInterval(timer); };
  }, [hash]);
  async function retry() {
    setBusy(true); setError("");
    try {
      setStatus(status?.artifacts.length === 2
        ? await retryDelivery(hash) : await completeBound(bound, history, standalone));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function download(kind: "pdf" | "json") {
    try { await downloadAgreement(hash, kind); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  return <section className="card return-delivery" data-testid="return-delivery-status">
    <div className="field-label">Agreement documents &amp; commanded delivery</div>
    <p className="sub" role="status">{status?.message ?? "Stored agreement documents are not yet available. No filing in VEX is confirmed."}</p>
    {status?.handoff_id && <div className="mono hashline">Handoff: {status.handoff_id}</div>}
    {status?.next_attempt && <p className="sub">Next automatic attempt: {status.next_attempt}</p>}
    <div className="row">
      {status?.artifacts.map(a => <button key={a.kind} className="btn ghost" type="button"
        data-testid={`download-stored-${a.kind}`} onClick={() => download(a.kind)}>
        {a.kind === "pdf" ? "Human-speed · PDF" : "Machine-speed · JSON"}
      </button>)}
      {status?.state !== "filed" && status?.state !== "local" && status?.state !== "awaiting_delivery_command" &&
        <button type="button" className="btn ghost" disabled={busy} onClick={retry}>
          {busy ? "Working…" : status?.artifacts.length === 2 ? "Retry return" : "Retry document generation"}
        </button>}
    </div>
    {status?.artifacts.map(a => <div className="sub hashline" key={a.kind}>{a.kind.toUpperCase()} SHA-256: {a.sha256} · {a.bytes} bytes</div>)}
    {error && <p className="notice stop" role="alert">{error}</p>}
    <p className="sub">Downloads serve the original stored bytes. Copy controls below remain available as the manual fallback.</p>
  </section>;
}
