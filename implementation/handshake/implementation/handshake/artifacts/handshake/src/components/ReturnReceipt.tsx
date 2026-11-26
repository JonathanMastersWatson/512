import { useState } from "react";
import type { BindRecord } from "@workspace/kernel-512";

export function ReturnReceipt({ record }: { record: BindRecord }) {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; failed: boolean } | null>(null);
  const values = [
    ["declaration_hash", record.record_hash],
    ["terms_hash", record.attestations.onboarding.terms_hash],
    ["bound_at", record.bound_at],
    ["worksheet_ref", record.worksheet_checksum],
    ["kernel_checksum", record.kernel_checksum],
    ["pinned_kernel_version", record.kernel_version],
  ] as const;
  const receipt = values.map(([name, value]) => `${name}: ${value}`).join("\n");

  async function copy(text: string, label: string) {
    setPending(true);
    setFeedback(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable in this browser.");
      }
      await navigator.clipboard.writeText(text);
      setFeedback({ message: `${label} copied.`, failed: false });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setFeedback({ message: `Copy failed: ${detail} Select and copy the displayed values manually.`, failed: true });
    } finally {
      setPending(false);
    }
  }

  return <section className="card return-receipt" aria-label="Return receipt — for VEX" data-testid="return-receipt">
    <div className="receipt-heading">
      <h2>Return receipt — for VEX</h2>
      <button type="button" className="btn ghost" data-testid="button-copy-receipt" disabled={pending}
        onClick={() => copy(receipt, "Receipt")}>Copy receipt</button>
    </div>
    <dl className="receipt-values">
      {values.map(([name, value]) => <div className="receipt-field" key={name}>
        <dt className="mono">{name}</dt>
        <dd>
          <div className="receipt-value-row">
            <code className="hashline" data-testid={`receipt-${name}`}>{value}</code>
            <button type="button" className="btn ghost" aria-label={`Copy ${name}`}
              data-testid={`button-copy-${name}`} disabled={pending}
              onClick={() => copy(value, name)}>Copy</button>
          </div>
          {name === "worksheet_ref" && <p className="sub receipt-caption">the worksheet’s SHA-256 fingerprint</p>}
        </dd>
      </div>)}
    </dl>
    <div className={`receipt-feedback${feedback?.failed ? " issue" : ""}`} role={feedback?.failed ? "alert" : "status"} aria-live="polite">
      {feedback?.message}
    </div>
  </section>;
}
