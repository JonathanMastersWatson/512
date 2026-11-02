import type { ChangeEvent, ReactNode } from "react";
import "../buy-side.css";

export type BuySideGoOutPanel = "A" | "B" | "C" | "D";

export type BuySideHarnessPolicy = {
  saddlebagAmount: string;
  perObjectPriceLimit: string;
  perTaskCap: string;
  dailyCap: string;
  escalationThresholdAmount: string;
  saddlebagExpiry: string;
  currency: string;
};

export type BuySideCredential = {
  credentialId: string;
  publicKeyFingerprint: string;
  declarationHash: string;
  expiry: string;
  revocationId: string;
  revoked: boolean;
  withdrawalTimestamp?: string | null;
};

export type BuySideHarnessPackage = {
  declarationHash: string;
  kernelChecksum: string;
  policyHash: string;
  policyValues: BuySideHarnessPolicy;
  credentialId: string;
  publicKeyFingerprint: string;
  revocationId: string;
  side: "buy";
  profileId: string;
  packId: string;
};

export type BuySideGoOutProps = {
  activePanel: BuySideGoOutPanel;
  onPanelChange: (panel: BuySideGoOutPanel) => void;
  declarationHash?: string | null;
  kernelChecksum?: string | null;
  profileId?: string | null;
  packId?: string | null;
  policy: BuySideHarnessPolicy;
  policyHash?: string | null;
  onPolicyChange: (next: BuySideHarnessPolicy) => void;
  onSavePolicy: () => void;
  policySaving?: boolean;
  policyError?: string | null;
  credential?: BuySideCredential | null;
  credentialIssuanceStatus?: "ready" | "not-yet-implemented" | "unavailable";
  credentialIssuanceReason?: string;
  onIssueCredential?: () => void;
  packageData?: BuySideHarnessPackage | null;
  onDownloadPackage?: () => void;
  onVerifyPackage?: () => void;
  onVerifySelectedPackage?: (file: File) => void;
  packageVerificationPending?: boolean;
  packageVerification?: "MATCH" | "MISMATCH" | "INVALID" | "UNAVAILABLE" | null;
  packageVerificationMessage?: string | null;
  packageVerificationDifferences?: string[];
  onRevoke?: () => void;
  revokeConfirmation: string;
  onRevokeConfirmationChange: (value: string) => void;
  revocationPending?: boolean;
};

const panelDetails: ReadonlyArray<{
  id: BuySideGoOutPanel;
  title: string;
  short: string;
}> = [
  { id: "A", title: "Harness policy", short: "POLICY" },
  { id: "B", title: "Credential", short: "CREDENTIAL" },
  { id: "C", title: "Harness package", short: "PACKAGE" },
  { id: "D", title: "Revoke", short: "REVOKE" },
];

const requiredPackageValues = (
  props: BuySideGoOutProps,
): props is BuySideGoOutProps & {
  declarationHash: string;
  kernelChecksum: string;
  policyHash: string;
  credential: BuySideCredential;
  profileId: string;
  packId: string;
  packageData: BuySideHarnessPackage;
} =>
  Boolean(
    props.declarationHash &&
      props.kernelChecksum &&
      props.policyHash &&
      props.credential &&
      props.profileId &&
      props.packId &&
      props.packageData,
  );

function ValueRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="bgo-value-row">
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
}

function PanelFrame({
  number,
  eyebrow,
  title,
  children,
}: {
  number: string;
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="bgo-panel" aria-labelledby={`bgo-title-${number}`}>
      <div className="bgo-panel-heading">
        <div>
          <p className="bgo-eyebrow">{eyebrow}</p>
          <h2 id={`bgo-title-${number}`}>{title}</h2>
        </div>
        <span className="bgo-panel-number" aria-hidden="true">
          {number} / 04
        </span>
      </div>
      {children}
    </section>
  );
}

export function BuySideGoOut({
  activePanel,
  onPanelChange,
  declarationHash,
  kernelChecksum,
  profileId,
  packId,
  policy,
  policyHash,
  onPolicyChange,
  onSavePolicy,
  policySaving = false,
  policyError,
  credential,
  credentialIssuanceStatus = "not-yet-implemented",
  credentialIssuanceReason = "Local key generation and safe one-time private-key delivery are not implemented in this build.",
  onIssueCredential,
  packageData,
  onDownloadPackage,
  onVerifyPackage,
  onVerifySelectedPackage,
  packageVerificationPending = false,
  packageVerification,
  packageVerificationMessage,
  packageVerificationDifferences = [],
  onRevoke,
  revokeConfirmation,
  onRevokeConfirmationChange,
  revocationPending = false,
}: BuySideGoOutProps) {
  const packageReady = requiredPackageValues({
    activePanel,
    onPanelChange,
    declarationHash,
    kernelChecksum,
    profileId,
    packId,
    policy,
    policyHash,
    onPolicyChange,
    onSavePolicy,
    policySaving,
    policyError,
    credential,
    credentialIssuanceStatus,
    credentialIssuanceReason,
    packageData,
    onDownloadPackage,
    onVerifyPackage,
    packageVerification,
    packageVerificationMessage,
    onRevoke,
    revokeConfirmation,
    onRevokeConfirmationChange,
    revocationPending,
  });
  const readyPackage = packageData as BuySideHarnessPackage;
  const activeIndex = panelDetails.findIndex((panel) => panel.id === activePanel);
  const displayCredential = credential ?? null;
  const credentialId = displayCredential?.credentialId ?? "";
  const canConfirmRevoke =
    Boolean(onRevoke && credentialId) &&
    revokeConfirmation === credentialId &&
    !displayCredential?.revoked &&
    !revocationPending;

  const updatePolicy = (key: keyof BuySideHarnessPolicy, value: string) => {
    onPolicyChange({ ...policy, [key]: value });
  };

  const renderPanel = () => {
    if (activePanel === "A") {
      return (
        <PanelFrame
          number="01"
          eyebrow="A / CONTROL THE OUTBOUND HARNESS"
          title="Harness policy (NOT kernel fields)"
        >
          <div className="bgo-policy-note" role="note">
            Harness policy (NOT kernel fields)
            <span>Policy amounts stay outside the buy declaration.</span>
          </div>
          <form
            className="bgo-policy-form"
            onSubmit={(event) => {
              event.preventDefault();
              onSavePolicy();
            }}
          >
            <label className="bgo-field">
              <span>Saddlebag amount <small>SIMULATED FUNDS</small></span>
              <input
                aria-label="Saddlebag amount (simulated funds)"
                inputMode="decimal"
                value={policy.saddlebagAmount}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  updatePolicy("saddlebagAmount", event.currentTarget.value)
                }
              />
            </label>
            <label className="bgo-field">
              <span>Per-object price limit</span>
              <input
                aria-label="Per-object price limit"
                inputMode="decimal"
                value={policy.perObjectPriceLimit}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  updatePolicy("perObjectPriceLimit", event.currentTarget.value)
                }
              />
            </label>
            <label className="bgo-field">
              <span>Per-task cap</span>
              <input
                aria-label="Per-task cap"
                inputMode="decimal"
                value={policy.perTaskCap}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  updatePolicy("perTaskCap", event.currentTarget.value)
                }
              />
            </label>
            <label className="bgo-field">
              <span>Daily cap</span>
              <input
                aria-label="Daily cap"
                inputMode="decimal"
                value={policy.dailyCap}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  updatePolicy("dailyCap", event.currentTarget.value)
                }
              />
            </label>
            <label className="bgo-field">
              <span>Escalation threshold amount</span>
              <input
                aria-label="Escalation threshold amount"
                inputMode="decimal"
                value={policy.escalationThresholdAmount}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  updatePolicy("escalationThresholdAmount", event.currentTarget.value)
                }
              />
            </label>
            <label className="bgo-field">
              <span>Saddlebag expiry</span>
              <input
                aria-label="Saddlebag expiry"
                type="datetime-local"
                value={policy.saddlebagExpiry}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  updatePolicy("saddlebagExpiry", event.currentTarget.value)
                }
              />
            </label>
            <label className="bgo-field">
              <span>Currency</span>
              <input
                aria-label="Currency"
                autoComplete="off"
                value={policy.currency}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  updatePolicy("currency", event.currentTarget.value)
                }
              />
            </label>
            <div className="bgo-policy-foot">
              <p>Saving creates a harness policy object and hash. Amounts are not written into the kernel record.</p>
              <button className="bgo-button bgo-button-primary" type="submit" disabled={policySaving}>
                {policySaving ? "Saving policy…" : "Save harness policy"}
              </button>
            </div>
          </form>
          {policyError ? (
            <p className="bgo-message bgo-message-error" role="alert">{policyError}</p>
          ) : null}
          {policyHash ? (
            <div className="bgo-hash-strip" aria-live="polite">
              <span>POLICY HASH</span>
              <code>{policyHash}</code>
              {declarationHash ? (
                <small>
                  Separate harness association, not part of the kernel bind
                  record: {declarationHash} → {policyHash}
                </small>
              ) : null}
            </div>
          ) : (
            <p className="bgo-muted-note">No saved policy hash is available yet.</p>
          )}
        </PanelFrame>
      );
    }

    if (activePanel === "B") {
      return (
        <PanelFrame number="02" eyebrow="B / BIND A WORKFLOW IDENTITY" title="Credential">
          {displayCredential ? (
            <div className="bgo-credential">
              <div className={`bgo-status ${displayCredential.revoked ? "is-revoked" : "is-issued"}`}>
                <span className="bgo-status-dot" aria-hidden="true" />
                {displayCredential.revoked ? "REVOKED" : "CREDENTIAL"}
              </div>
              <dl className="bgo-value-list">
                <ValueRow label="Credential ID" value={displayCredential.credentialId} />
                <ValueRow label="Public-key fingerprint" value={displayCredential.publicKeyFingerprint} />
                <ValueRow label="Bound declaration hash" value={displayCredential.declarationHash} />
                <ValueRow label="Expiry" value={displayCredential.expiry} />
                <ValueRow label="Revocation ID" value={displayCredential.revocationId} />
                {displayCredential.revoked ? (
                  <ValueRow label="Withdrawal timestamp" value={displayCredential.withdrawalTimestamp ?? "Unavailable"} />
                ) : null}
              </dl>
              {displayCredential.revoked ? (
                <p className="bgo-message bgo-message-warning">
                  Future proposals will be denied: CONSENT_WITHDRAWN. Past receipts remain verifiable.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="bgo-unavailable" role="status">
              <span
                className={`bgo-status ${credentialIssuanceStatus === "ready" ? "is-issued" : "is-unavailable"}`}
              >
                {credentialIssuanceStatus === "unavailable"
                  ? "UNAVAILABLE"
                  : credentialIssuanceStatus === "ready"
                    ? "LOCAL ISSUANCE AVAILABLE"
                    : "NOT YET IMPLEMENTED"}
              </span>
              <h3>Issue workflow credential</h3>
              {credentialIssuanceStatus === "ready" ? (
                <p>
                  A local Ed25519 keypair is generated on request. The private
                  key is downloaded once and is not stored or redisplayed here.
                </p>
              ) : (
                <p>{credentialIssuanceReason}</p>
              )}
              <p className="bgo-unavailable-detail">
                {credentialIssuanceStatus === "ready"
                  ? "No credential has been issued yet."
                  : "No credential has been issued. This panel does not simulate keys."}
              </p>
              <button
                className="bgo-button"
                type="button"
                onClick={onIssueCredential}
                disabled={
                  !onIssueCredential || credentialIssuanceStatus !== "ready"
                }
              >
                Issue workflow credential
              </button>
            </div>
          )}
          <p className="bgo-panel-footnote">
            A credential is only displayed when supplied by the caller. No private key is collected or shown here.
          </p>
        </PanelFrame>
      );
    }

    if (activePanel === "C") {
      return (
        <PanelFrame number="03" eyebrow="C / INSPECT THE BOUND ARTIFACT" title="Harness package">
          {packageReady ? (
            <>
              <div className="bgo-package-summary">
                <span className="bgo-status is-issued">PACKAGE READY</span>
                <p>Declaration, policy, credential, profile and pack are present.</p>
              </div>
              <dl className="bgo-value-list bgo-package-facts">
                <ValueRow label="Declaration hash" value={readyPackage.declarationHash} />
                <ValueRow label="Kernel checksum" value={readyPackage.kernelChecksum} />
                <ValueRow label="Policy hash" value={readyPackage.policyHash} />
                <ValueRow label="Credential ID" value={readyPackage.credentialId} />
                <ValueRow label="Public-key fingerprint" value={readyPackage.publicKeyFingerprint} />
                <ValueRow label="Revocation ID" value={readyPackage.revocationId} />
                <ValueRow label="Side" value={readyPackage.side} />
                <ValueRow label="Profile ID" value={readyPackage.profileId} />
                <ValueRow label="Pack ID" value={readyPackage.packId} />
              </dl>
              <details className="bgo-json-details">
                <summary>Inspect package JSON</summary>
                <pre>{JSON.stringify(readyPackage, null, 2)}</pre>
              </details>
              <div className="bgo-package-actions">
                <button className="bgo-button bgo-button-primary" type="button" onClick={onDownloadPackage} disabled={!onDownloadPackage}>
                  Download package JSON
                </button>
                <button
                  className="bgo-button"
                  type="button"
                  onClick={onVerifyPackage}
                  disabled={!onVerifyPackage || packageVerificationPending}
                  aria-busy={packageVerificationPending}
                >
                  {packageVerificationPending
                    ? "Checking package…"
                    : packageVerification === "UNAVAILABLE"
                      ? "Recheck local hashing"
                      : "Verify this package"}
                </button>
              </div>
              <label className="bgo-field">
                <span>Verify a downloaded package JSON</span>
                <input
                  aria-label="Select downloaded package JSON to verify"
                  type="file"
                  accept=".json,application/json"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) onVerifySelectedPackage?.(file);
                  }}
                  disabled={
                    !onVerifySelectedPackage || packageVerificationPending
                  }
                />
              </label>
              <p className="bgo-panel-footnote">
                The selected file is checked in this browser and is not uploaded.
              </p>
              <div className="bgo-self-test">
                <span>Local self-test — not a trade</span>
                {packageVerificationPending ? (
                  <strong className="is-pending" role="status">
                    CHECKING
                  </strong>
                ) : packageVerification ? (
                  <strong
                    className={
                      packageVerification === "MATCH"
                        ? "is-match"
                        : packageVerification === "MISMATCH"
                          ? "is-mismatch"
                        : packageVerification === "INVALID"
                          ? "is-invalid"
                          : "is-unavailable"
                    }
                    role="status"
                  >
                    {packageVerification}
                  </strong>
                ) : (
                  <strong className="is-pending">NOT RUN</strong>
                )}
                {packageVerificationMessage ? (
                  <p role="status" data-testid="package-verification-message">
                    {packageVerificationMessage}
                  </p>
                ) : null}
                {packageVerification === "MISMATCH" &&
                packageVerificationDifferences.length > 0 ? (
                  <div
                    className="bgo-package-differences"
                    data-testid="package-verification-differences"
                  >
                    <h3>Fields that differ</h3>
                    <ul>
                      {packageVerificationDifferences.map((field) => (
                        <li key={field}>{field}</li>
                      ))}
                    </ul>
                    <p>
                      Field names only; a mismatch does not establish trust.
                    </p>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div className="bgo-unavailable" role="status">
              <span className="bgo-status is-unavailable">UNAVAILABLE</span>
              <h3>Package not available</h3>
              <p>A package is shown only after its bound declaration, policy, credential, profile and pack are supplied.</p>
              <p className="bgo-unavailable-detail">
                {declarationHash && kernelChecksum
                  ? "One or more required package bindings are not yet available."
                  : "A bound buy declaration is not present."}
              </p>
            </div>
          )}
        </PanelFrame>
      );
    }

    return (
      <PanelFrame number="04" eyebrow="D / WITHDRAW AUTHORITY" title="Revoke">
        {displayCredential ? (
          <>
            <div className={`bgo-revoke-state ${displayCredential.revoked ? "is-revoked" : ""}`}>
              <span className="bgo-eyebrow">CURRENT CREDENTIAL</span>
              <code>{displayCredential.credentialId}</code>
              <strong>{displayCredential.revoked ? "REVOKED" : "ACTIVE"}</strong>
              {displayCredential.revoked && displayCredential.withdrawalTimestamp ? (
                <span className="bgo-revoke-time">Withdrawal timestamp · {displayCredential.withdrawalTimestamp}</span>
              ) : null}
            </div>
            {displayCredential.revoked ? (
              <p className="bgo-message bgo-message-warning">
                Future proposals will be denied: CONSENT_WITHDRAWN. Past receipts remain verifiable.
              </p>
            ) : (
              <div className="bgo-revoke-form">
                <p>Type the credential ID exactly to confirm revocation. This withdraws future authority; it does not undo past actions.</p>
                <label className="bgo-field">
                  <span>Confirm credential ID</span>
                  <input
                    aria-label="Type credential ID to confirm revocation"
                    autoComplete="off"
                    value={revokeConfirmation}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      onRevokeConfirmationChange(event.currentTarget.value)
                    }
                  />
                </label>
                <button
                  className="bgo-button bgo-button-danger"
                  type="button"
                  onClick={onRevoke}
                  disabled={!canConfirmRevoke}
                >
                  {revocationPending ? "Recording withdrawal…" : "Revoke this harness"}
                </button>
                <p className="bgo-revoke-hint" aria-live="polite">
                  {revokeConfirmation && revokeConfirmation !== credentialId
                    ? "The entered ID does not match."
                    : "Past receipts remain verifiable."}
                </p>
              </div>
            )}
          </>
        ) : (
          <div className="bgo-unavailable" role="status">
            <span className="bgo-status is-unavailable">UNAVAILABLE</span>
            <h3>No credential to revoke</h3>
            <p>Revocation is unavailable because no workflow credential is present.</p>
          </div>
        )}
      </PanelFrame>
    );
  };

  return (
    <div
      className="buy-side-go-out"
      role="region"
      aria-label="Buy-side GO OUT harness"
      data-testid="screen-go-out"
    >
      <header className="bgo-header">
        <div className="bgo-brand">
          <span className="bgo-mark" aria-hidden="true">512</span>
          <div>
            <p className="bgo-eyebrow">BUY-SIDE ONBOARDING / VOLUNTARY</p>
            <h1>GO OUT</h1>
          </div>
        </div>
        <div className="bgo-header-record">
          <span>DECLARATION</span>
          <code>{declarationHash || "NOT BOUND"}</code>
        </div>
      </header>
      <div className="bgo-layout">
        <nav className="bgo-nav" aria-label="GO OUT panels">
          <p className="bgo-eyebrow">OUTBOUND HARNESS</p>
          <ol>
            {panelDetails.map((panel, index) => (
              <li key={panel.id}>
                <button
                  type="button"
                  aria-current={activePanel === panel.id ? "step" : undefined}
                  aria-label={`Panel ${panel.id}: ${panel.title}`}
                  onClick={() => onPanelChange(panel.id)}
                >
                  <span className="bgo-nav-index">{panel.id}</span>
                  <span className="bgo-nav-label">{panel.short}</span>
                  {index === activeIndex ? <span className="bgo-nav-current">CURRENT</span> : null}
                </button>
              </li>
            ))}
          </ol>
          <div className="bgo-nav-note">
            <span className="bgo-eyebrow">BEFORE RUNTIME</span>
            <p>Inspect the declaration, spending policy, credential, package and revoke state before any runtime exists.</p>
          </div>
        </nav>
        <div className="bgo-main">
          <div className="bgo-progress" aria-label={`Panel ${activePanel} of D`}>
            <span>{String(activeIndex + 1).padStart(2, "0")}</span>
            <div aria-hidden="true"><i style={{ width: `${((activeIndex + 1) / panelDetails.length) * 100}%` }} /></div>
            <span>04</span>
          </div>
          {renderPanel()}
          <footer className="bgo-footer">
            <span>512 / BUY SIDE</span>
            <span>DECLARATION FIRST · RUNTIME NOT YET ACTIVE</span>
            <div className="bgo-footer-actions">
              <button
                className="bgo-button"
                type="button"
                onClick={() => onPanelChange(panelDetails[Math.max(0, activeIndex - 1)].id)}
                disabled={activeIndex <= 0}
              >
                Previous
              </button>
              <button
                className="bgo-button"
                type="button"
                onClick={() => onPanelChange(panelDetails[Math.min(panelDetails.length - 1, activeIndex + 1)].id)}
                disabled={activeIndex >= panelDetails.length - 1}
              >
                Next panel
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
