import { useEffect, useRef, useState } from "react";
import { CANONICAL_INVARIANTS } from "@workspace/kernel-512";
import { HandshakeIcon } from "./HandshakeIcon";
import {
  PANELS, PANEL_IDS, FIELDS, OVERFLOW_LINE, EXIT_PRESET, CHANGE_PRESETS, MIRRORED_CONTACT,
  fieldById, fieldsForPanel, addableForPanel, type Field, type Panel,
} from "./field-menu";
import {
  createDraft, setAnswer, declineAnswer, addDetail, answerFor, confirmBindConsent,
  answerIssues, panelComplete, bindingIssues, depthLabel, reviewSentences, growDraft,
  type Draft, type BoundDeclaration,
} from "./declaration";
import {
  canGenerate, generateTerms, editTerms, hashText, hashBytes, confirmTerms, selectDoor, downloadTerms,
} from "./terms";
import { bindDeclaration, verifyDeclaration, checkIntegrity } from "./binding";
import { loadState, saveState, type StoredState } from "./storage";
import { ReturnReceipt } from "./components/ReturnReceipt";
import { ReturnDeliveryStatus } from "./components/ReturnDeliveryStatus";
import { completeBound, prepareLaunch } from "./handoff";
import { draftFromLaunch, NO_CARRIED_ANSWERS } from "./launch-answers";
import type { HandshakeStatus } from "@workspace/api-client-react";
import { createDemoDraft, DEMO_PRESETS, type DemoId } from "./demo-presets";
import { createAgreementExports, downloadExport } from "./agreement-export";

const TERMS_CAP = 12000;
const EVIDENCE_CAP = 2048;
const HELPER_CAP = 12000;

type Integrity = { status: "loading" } | { status: "pass"; computed: string } | { status: "stop"; computed: string };

function initial(): { state: StoredState; loadError: string | null } {
  try {
    return { state: loadState(), loadError: null };
  } catch (e) {
    return { state: { draft: createDraft(), records: [], selectedHash: null },
      loadError: e instanceof Error ? e.message : "Saved local declaration could not be read." };
  }
}

function Counter({ len, cap }: { len: number; cap: number }) {
  return (
    <div className="meta">
      <span className="overflow">{OVERFLOW_LINE}</span>
      <span className={len > cap ? "over mono" : "mono"}>{len} / {cap}</span>
    </div>
  );
}

export default function App() {
  const [boot] = useState(initial);
  const [draft, setDraft] = useState<Draft>(boot.state.draft);
  const [records, setRecords] = useState<BoundDeclaration[]>(boot.state.records);
  const [selectedHash, setSelectedHash] = useState<string | null>(boot.state.selectedHash);
  const [loadError] = useState(boot.loadError);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("I");
  const [view, setView] = useState<"form" | "record">(boot.state.selectedHash ? "record" : "form");
  const [integrity, setIntegrity] = useState<Integrity>({ status: "loading" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [verify, setVerify] = useState<{ hash: string; ok: boolean; errors: string[] } | null>(null);
  const [helperText, setHelperText] = useState("");
  const [helperHash, setHelperHash] = useState("");
  const [helperSource, setHelperSource] = useState("");
  const [demoId, setDemoId] = useState<DemoId | null>(null);
  const [launchState, setLaunchState] = useState<"loading" | "ready" | "failed">(
    new URLSearchParams(location.search).has("handoff") ? "loading" : "ready");
  const [launchMessage, setLaunchMessage] = useState("");
  const [deliveries, setDeliveries] = useState<Record<string, HandshakeStatus>>({});
  const realWorkspace = useRef<StoredState>(boot.state);
  const demoWorkspaces = useRef<Partial<Record<DemoId, StoredState>>>({});

  useEffect(() => {
    let live = true;
    prepareLaunch().then(result => {
      if (!live) return;
      if (result) {
        const carried = draftFromLaunch(result.answers);
        setDraft({ ...carried.draft, launchInitialized: true });
        setRecords([]); setSelectedHash(null);
        setView("form");
        setLaunchMessage([
          Object.keys(carried.draft.answers).length ? "" : NO_CARRIED_ANSWERS,
          carried.unmapped.length ? `No independent menu field for: ${carried.unmapped.join(", ")}. Not applied.` : "",
        ].filter(Boolean).join(" "));
      } else if (new URLSearchParams(location.search).has("handoff") && !boot.state.draft.launchInitialized) {
        setDraft({ ...draftFromLaunch({}).draft, launchInitialized: true });
        setLaunchMessage(NO_CARRIED_ANSWERS);
      }
      setLaunchState("ready");
    }).catch(() => {
      if (live) {
        setDraft({ ...draftFromLaunch({}).draft, launchInitialized: true });
        setRecords([]); setSelectedHash(null); setView("form");
        setLaunchState("ready"); setLaunchMessage(NO_CARRIED_ANSWERS);
      }
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    checkIntegrity()
      .then(r => { if (live) setIntegrity(r.ok ? { status: "pass", computed: r.computed } : { status: "stop", computed: r.computed }); })
      .catch(e => { if (live) setIntegrity({ status: "stop", computed: e instanceof Error ? e.message : "integrity check failed" }); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (loadError) return; // never overwrite unreadable saved data
    if (demoId !== null) {
      demoWorkspaces.current[demoId] = { draft, records, selectedHash };
      return; // Demo sessions never write the real workspace's storage.
    }
    try {
      saveState({ draft, records, selectedHash });
      realWorkspace.current = { draft, records, selectedHash };
      setSaveError(null);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Local save failed.");
    }
  }, [draft, records, selectedHash, loadError, demoId]);

  const locked = integrity.status !== "pass" || !!loadError || launchState !== "ready";

  function restoreWorkspace(state: StoredState) {
    setDraft(state.draft); setRecords(state.records); setSelectedHash(state.selectedHash);
    setPanel("I"); setView(state.selectedHash ? "record" : "form");
    setVerify(null); setError(null);
    setHelperText(""); setHelperHash(""); setHelperSource("");
  }
  async function selectDemo(id: DemoId) {
    setBusy(true);
    try {
      const state = demoWorkspaces.current[id] ?? {
        draft: await createDemoDraft(id, new URL(import.meta.env.BASE_URL, window.location.origin).href),
        records: [], selectedHash: null,
      };
      setDemoId(id); restoreWorkspace(state);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  function leaveDemo() {
    setDemoId(null); restoreWorkspace(realWorkspace.current);
  }
  async function exportAgreement(format: "human" | "machine", bound?: BoundDeclaration) {
    setBusy(true);
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}schema-prime/core.v5.json`);
      if (!response.ok) throw new Error(`Schema PRIME could not be retrieved (${response.status}).`);
      const files = await createAgreementExports({ draft, bound, history: records, preset: demoId ?? undefined }, await response.text());
      if (format === "human") downloadExport(files.humanFilename, files.human, "text/plain;charset=utf-8");
      else downloadExport(files.machineFilename, JSON.stringify(files.machine, null, 2) + "\n", "application/json");
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  function exportButtons(bound?: BoundDeclaration) {
    return <div className="card" data-testid="agreement-downloads">
      <div className="field-label">{bound ? "Final agreement · BOUND" : "UNBOUND / FAILED report · not an agreement"}</div>
      <p className="sub">Same outcome, two formats. Machine-speed validates against Schema PRIME v5.1.0 and carries its SHA-256 pin.</p>
      <div className="row">
        <button type="button" className="btn ghost" data-testid="download-human" disabled={busy || locked} onClick={() => exportAgreement("human", bound)}>Human-speed · .txt</button>
        <button type="button" className="btn ghost" data-testid="download-machine" disabled={busy || locked} onClick={() => exportAgreement("machine", bound)}>Machine-speed · .json</button>
      </div>
    </div>;
  }

  function apply(fn: (d: Draft) => Draft) {
    try { setDraft(fn(draft)); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  async function applyAsync(fn: (d: Draft) => Promise<Draft>) {
    setBusy(true);
    try { setDraft(await fn(draft)); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  const isSuperseded = (b: BoundDeclaration) => records.some(r => r.record.prior_record_hash === b.record.record_hash);
  const selected = records.find(r => r.record.record_hash === selectedHash) ?? null;
  const consumedDraft = records.find(r => r.record.prior_record_hash === draft.priorHash);

  useEffect(() => {
    let live = true;
    if (selected) verifyDeclaration(selected, records)
      .then(result => { if (live) setVerify({ hash: selected.record.record_hash, ...result }); })
      .catch(e => { if (live) setVerify({ hash: selected.record.record_hash, ok: false, errors: [String(e)] }); });
    return () => { live = false; };
  }, [selectedHash, records]);

  function openPanel(p: Panel) {
    if (consumedDraft) {
      setSelectedHash(consumedDraft.record.record_hash); setView("record");
      setError("This draft is already bound. Use “Add detail to this declaration” to open its next version.");
      return;
    }
    setPanel(p); setView("form"); window.scrollTo({ top: 0 });
  }

  async function bind() {
    setBusy(true);
    try {
      const bound = await bindDeclaration(draft, records);
      setRecords([...records, bound]);
      setSelectedHash(bound.record.record_hash);
      setVerify(null);
      setView("record");
      setError(null);
      // Local bind remains valid even if generation or delivery fails.
      try {
        const status = await completeBound(bound, [...records, bound], demoId !== null);
        setDeliveries(previous => ({ ...previous, [bound.record.record_hash]: status }));
      } catch (e) {
        setError(`Bound locally; agreement delivery is not confirmed: ${e instanceof Error ? e.message : String(e)}`);
      }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function runVerify(b: BoundDeclaration) {
    setBusy(true);
    try { const r = await verifyDeclaration(b, records); setVerify({ hash: b.record.record_hash, ...r }); }
    catch (e) { setVerify({ hash: b.record.record_hash, ok: false, errors: [e instanceof Error ? e.message : String(e)] }); }
    finally { setBusy(false); }
  }

  function grow(b: BoundDeclaration) {
    if (isSuperseded(b)) { setError("This version has been superseded. Grow the latest version."); return; }
    setDraft(growDraft(b));
    setError(null);
    setPanel("I"); setView("form"); window.scrollTo({ top: 0 });
  }

  async function onHelperFile(file: File | undefined) {
    if (!file) return;
    try {
      const h = await hashBytes(await file.arrayBuffer());
      setHelperHash(h); setHelperSource(`file: ${file.name} (${file.size} bytes)`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  async function onHelperText() {
    try { setHelperHash(await hashText(helperText)); setHelperSource(`pasted text (${helperText.length} characters)`); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  // ---------- field rendering ----------
  function renderField(f: Field) {
    const a = answerFor(draft, f.id);
    const def = f.definition;
    const value = a?.state === "value" ? a.value : "";
    const declined = a?.state === "declined";
    const providing = a?.state === "value";
    const question = f.id === "change.notice_period_days"
      ? "Would you like to state your change-notice period?"
      : f.id === "change.material_definition"
      ? "Would you like to state what counts as a material change?"
      : f.id === "access.identity_requirement"
      ? "Would you like to state your participant identity requirements?"
      : `Would you like to state your ${f.label.toLowerCase()}?`;
    const issues = answerIssues(draft, f.id);
    const set = (v: string, extra = {}) => apply(d => setAnswer(f.core ? d : addDetail(d, f.id), f.id, v, extra));
    let control;
    if (f.id === "exit_notice") {
      control = <div className="choices">
        <button type="button" data-testid="choice-exit-preset" className={`choice ${value === EXIT_PRESET ? "on" : ""}`} onClick={() => set(EXIT_PRESET)}>{EXIT_PRESET}</button>
      </div>;
    } else if (f.id === "change.notice_method") {
      control = <div className="choices">
        {CHANGE_PRESETS.map(p => <button key={p} type="button" data-testid={`choice-change-${p.slice(0, 8)}`} className={`choice ${value === p ? "on" : ""}`} onClick={() => set(p)}>{p}</button>)}
      </div>;
    } else if (def.type === "enum" && def.options) {
      control = <div className="choices">
        {def.options.map(o => <button key={o} type="button" aria-pressed={value === o} data-testid={`choice-${f.id}-${o}`} className={`choice ${value === o ? "on" : ""}`} onClick={() => set(o)}>{o}</button>)}
      </div>;
    } else if (def.type === "metric-with-as-of-date") {
      control = <div className="grid2">
        <div>
          <div className="sub">Value{def.unit ? ` (${def.unit})` : ""}</div>
          <input aria-label={f.label} type="text" inputMode="decimal" maxLength={f.cap} value={value} data-testid={`input-${f.id}`} onChange={e => set(e.target.value)} />
          <Counter len={value.length} cap={f.cap} />
        </div>
        <div>
          <div className="sub">As of date</div>
          <input aria-label={`${f.label} as-of date`} type="date" value={a?.asOf ?? ""} data-testid={`input-${f.id}-asof`} onChange={e => set(value, { asOf: e.target.value })} />
        </div>
      </div>;
    } else if (def.type === "identifier-with-verification-class") {
      const ev = a?.evidence ?? "";
      control = <>
        <input aria-label={f.label} type="text" maxLength={f.cap} value={value} data-testid={`input-${f.id}`} onChange={e => set(e.target.value)} />
        <Counter len={value.length} cap={f.cap} />
        {def.sensitive && <div className="notice warn">Sensitive: must be verified with an evidence reference. The identifier itself is not retained in the record or saved draft. After a reload, re-enter it to bind.</div>}
        <div className="sub">Verification class</div>
        <div className="choices">
          {(["self_asserted", "verifiable", "verified"] as const).map(v =>
            <button key={v} type="button" data-testid={`choice-${f.id}-${v}`} className={`choice ${a?.verification === v ? "on" : ""}`} onClick={() => set(value, { verification: v })}>{v}</button>)}
        </div>
        <div className="sub">Evidence reference</div>
        <input aria-label={`${f.label} evidence reference`} type="text" maxLength={EVIDENCE_CAP} value={ev} data-testid={`input-${f.id}-evidence`} onChange={e => set(value, { evidence: e.target.value })} />
        <Counter len={ev.length} cap={EVIDENCE_CAP} />
      </>;
    } else if (f.rows > 1) {
      control = <>
        <textarea aria-label={f.label} rows={f.rows} maxLength={f.cap} value={value} data-testid={`input-${f.id}`} onChange={e => set(e.target.value)} />
        <Counter len={value.length} cap={f.cap} />
      </>;
    } else {
      const type = def.type === "contact" ? "email" : /uri|url/.test(f.id) ? "url" : "text";
      control = <>
        <input aria-label={f.label} type={type} maxLength={f.cap} value={value} data-testid={`input-${f.id}`} onChange={e => set(e.target.value)} />
        <Counter len={value.length} cap={f.cap} />
      </>;
    }
    return (
      <div className="card" key={f.id} data-testid={`field-${f.id}`}>
        <div className="field-head">
          <div>
            <div className="field-label">{f.core ? f.label : question}</div>
            {a?.source === "vex-prime" && <div className="sub" data-testid={`carried-${f.id}`}>
              {a.value === a.carriedValue ? "Carried from VEX PRIME" : "Edited here · originally carried from VEX PRIME"}
            </div>}
          </div>
          <div className="row">
            {!f.core && draft.added.includes(f.id) && <span className="tag added">ADDED DETAIL</span>}
            {declined && <span className="tag declined">{draft.answers[f.id]?.state === "declined" ? "DECLINED" : "DECLINED BY DEFAULT"}</span>}
          </div>
        </div>
        {!f.core && <div className="choices" role="group" aria-label={question} style={{ marginBottom: 14 }}>
          <button type="button" className={`choice ${providing ? "on" : ""}`} aria-pressed={providing}
            aria-controls={`answer-${f.id}`} data-testid={`button-provide-${f.id}`}
            onClick={() => { if (!providing) set(""); }}>Provide an answer</button>
          <button type="button" className={`choice ${declined ? "on" : ""}`} aria-pressed={declined}
            data-testid={`button-decline-${f.id}`}
            onClick={() => { if (!declined) apply(d => declineAnswer(d, f.id)); }}>Decline to answer</button>
        </div>}
        {f.id === "terms.reference_uri" && draft.terms.door === "generated" && <div className="notice">Put this file anywhere public and paste its address here — the fingerprint already matches its exact words.</div>}
        {(f.core || providing) && <div id={`answer-${f.id}`}>{control}</div>}
        {!f.core && declined && <p className="sub" role="status" data-testid={`declined-message-${f.id}`}>
          Decline to answer is the default. It is recorded only when you consent and bind. Your other answers are unchanged.
          {" "}You can choose “Provide an answer” to change your choice.
        </p>}
        {f.id === "escalation_contact" && <div className="meta"><span>{draft.answers[MIRRORED_CONTACT]
          ? "The accountable party contact is stated separately."
          : "This email also supplies the accountable party contact."}</span></div>}
        {(f.core || providing) && issues.length > 0 && <div className="issue" data-testid={`issue-${f.id}`}>{issues[0]}</div>}
      </div>
    );
  }

  // ---------- Panel IV ----------
  function renderTerms() {
    const t = draft.terms;
    const fields = fieldsForPanel("IV", draft.added);
    const uri = fields.find(f => f.id === "terms.reference_uri");
    const extra = fields.filter(f => !f.id.startsWith("terms.reference_uri") && !["terms.version", "terms.hash"].includes(f.id));
    const confirmed = t.confirmedText !== null && t.confirmedText === t.text && !!t.hash;
    return <>
      <div className="doors">
        <button type="button" data-testid="door-generated" className={`door ${t.door === "generated" ? "on" : ""}`} onClick={() => apply(d => selectDoor(d, "generated"))}>
          <b>Door 1 — Write my terms from my answers</b><span>Generated from panels I, II, III, V and VI. Edit, confirm, download, publish.</span>
        </button>
        <button type="button" data-testid="door-existing" className={`door ${t.door === "existing" ? "on" : ""}`} onClick={() => apply(d => selectDoor(d, "existing"))}>
          <b>Door 2 — I already have terms</b><span>Give the address, version and SHA-256 of the exact published words.</span>
        </button>
      </div>

      {t.door === "generated" ? <>
        <div className="card">
          <div className="field-head"><div className="field-label">Generated terms</div><span className="tag">{t.version ? `Version ${t.version}` : "Not generated"}</span></div>
          {!canGenerate(draft) && <div className="notice warn">Answer panels I, II, III, V and VI first. <span className="row" style={{ marginTop: 6 }}>
            <button type="button" className="btn ghost" data-testid="button-goto-V" onClick={() => openPanel("V")}>Go to V</button>
            <button type="button" className="btn ghost" data-testid="button-goto-VI" onClick={() => openPanel("VI")}>Go to VI</button></span></div>}
          <div className="row" style={{ marginBottom: 12 }}>
            <button type="button" className="btn" data-testid="button-generate-terms" disabled={!canGenerate(draft)} onClick={() => apply(generateTerms)}>{t.revision ? "Regenerate from answers" : "Generate terms"}</button>
          </div>
          {t.version && <>
            <textarea className="terms" maxLength={TERMS_CAP} value={t.text} data-testid="input-terms-text" onChange={e => apply(d => editTerms(d, e.target.value))} />
            <Counter len={t.text.length} cap={TERMS_CAP} />
            <div className="row" style={{ marginTop: 12 }}>
              <button type="button" className="btn accent" data-testid="button-confirm-terms" disabled={busy || confirmed || !t.text.trim()} onClick={() => applyAsync(confirmTerms)}>Confirm these exact words</button>
              <button type="button" className="btn ghost" data-testid="button-download-terms" disabled={!confirmed} onClick={() => { try { downloadTerms(draft); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>Download .txt</button>
            </div>
            <div className="sub">SHA-256 of the exact displayed words</div>
            <div className="hashline" data-testid="text-terms-hash">{t.hash || "Not confirmed — edits clear the fingerprint."}</div>
          </>}
        </div>
        {t.history.length > 0 && <div className="card">
          <div className="field-label">Terms version history</div>
          {t.history.map((h, i) => <details key={`${h.hash}-${i}`} style={{ marginTop: 10 }}>
            <summary className="mono" style={{ cursor: "pointer", fontSize: 13 }}>{h.version} — <span className="tag">SUPERSEDED</span> {h.hash.slice(0, 16)}…</summary>
            <pre className="payload">{h.text}</pre>
          </details>)}
        </div>}
        {uri && renderField(uri)}
      </> : <>
        {uri && renderField(uri)}
        {renderField(fieldById("terms.version"))}
        <div className="card">
          <div className="field-label">SHA-256 helper</div>
          <div className="lede" style={{ margin: "4px 0 10px", fontSize: 13 }}>Hash a file or paste the exact published text. Nothing leaves this browser.</div>
          <input type="file" accept=".txt,text/plain" aria-label="Terms file to fingerprint" data-testid="input-helper-file" onChange={e => onHelperFile(e.target.files?.[0])} />
          <div className="sub">Or paste the exact text</div>
          <textarea aria-label="Exact existing terms text to fingerprint" rows={5} className="mono" maxLength={HELPER_CAP} value={helperText} data-testid="input-helper-text" onChange={e => { setHelperText(e.target.value); setHelperHash(""); }} />
          <Counter len={helperText.length} cap={HELPER_CAP} />
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" className="btn ghost" data-testid="button-hash-text" disabled={!helperText} onClick={onHelperText}>Hash pasted text</button>
            <button type="button" className="btn accent" data-testid="button-use-hash" disabled={!helperHash} onClick={() => apply(d => setAnswer(d, "terms.hash", helperHash, { verification: "self_asserted" }))}>Use this hash</button>
          </div>
          {helperHash && <><div className="sub">From {helperSource}</div><div className="hashline" data-testid="text-helper-hash">{helperHash}</div></>}
        </div>
        {renderField(fieldById("terms.hash"))}
      </>}
      {extra.map(renderField)}
    </>;
  }

  // ---------- Panel VII ----------
  function renderReview() {
    const issues = bindingIssues(confirmBindConsent(draft, true));
    const readback = reviewSentences(draft).filter(s => fieldById(s.id).core || answerFor(draft, s.id)?.state === "value");
    const declines = FIELDS.filter(f => !f.core && answerFor(draft, f.id)?.state === "declined").length;
    return <>
      <div className="card">
        <div className="depthrow" data-testid="text-depth"><HandshakeIcon size={22} />{depthLabel(draft)}</div>
        <div className="count" data-testid="text-count" style={{ marginTop: 4 }}>{readback.length} answers · {declines} optional details declined</div>
        <div style={{ marginTop: 14 }}>
          {readback.map(s => <button key={s.id} type="button" className="sentence" data-testid={`sentence-${s.id}`} onClick={() => openPanel(fieldById(s.id).panel)}>{s.text}</button>)}
        </div>
      </div>
      <div className="card">
        <p className="lede" style={{fontSize:13}}>Optional details remain declined unless you chose to provide an answer. Nothing is bound until you confirm below.</p>
        <label className="check">
          <input type="checkbox" checked={draft.bindConsent} data-testid="checkbox-bind-consent" onChange={e => apply(d => confirmBindConsent(d, e.target.checked))} />
          <span>I consent to bind these answers and my declined optional details. I confirm the terms are publicly available at the stated address, with these exact words.</span>
        </label>
        <p className="sub">Local, unwitnessed declaration. Terms availability is your attestation, not an independent check.</p>
        {issues.length > 0 && <ul className="issues" data-testid="list-binding-issues">{issues.map((i, n) => <li key={n}>{i}</li>)}</ul>}
        <button type="button" className="btn accent" data-testid="button-bind" disabled={busy || bindingIssues(draft).length > 0} onClick={bind}>{busy ? "Binding…" : `Bind version ${draft.version}`}</button>
      </div>
      {exportButtons()}
    </>;
  }

  function renderRecord(b: BoundDeclaration) {
    const superseded = isSuperseded(b);
    return <>
      <div className="eyebrow">BOUND RECORD · VERSION {b.version}</div>
      <h1 className="headline">{superseded ? "Superseded declaration" : "Bound declaration"}</h1>
      <p className="lede">Unwitnessed — local record only.</p>
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="depthrow">{b.depth}</span>
          <span className={`tag ${superseded ? "declined" : "added"}`} data-testid="status-record">{superseded ? "SUPERSEDED" : "CURRENT"}</span>
        </div>
        <div className="sub">Record hash</div><div className="hashline" data-testid="text-record-hash">{b.record.record_hash}</div>
        <div className="sub">Kernel checksum</div><div className="hashline" data-testid="text-kernel-checksum">{b.record.kernel_checksum}</div>
        <div className="sub">Prior record</div><div className="hashline">{b.record.prior_record_hash ?? "none — genesis"}</div>
        <div className="sub">Bound at</div><div className="mono" style={{ fontSize: 13 }}>{b.record.bound_at}</div>
      </div>
      <ReturnDeliveryStatus key={`delivery-${b.record.record_hash}`} bound={b} history={records}
        initialStatus={deliveries[b.record.record_hash]} standalone={demoId !== null} />
      <ReturnReceipt key={b.record.record_hash} record={b.record} />
      <div className="card">
        <div className="field-label" style={{ marginBottom: 8 }}>Gate results</div>
        <div className="checks">{Object.entries(b.checks).map(([k, v]) => <div key={k} className={v ? "p" : "f"} data-testid={`check-${k}`}>{v ? "PASS" : "FAIL"} {k}</div>)}</div>
      </div>
      <div className="card">
        <div className="field-label" style={{ marginBottom: 8 }}>Canonical payload</div>
        <pre className="payload" data-testid="text-payload">{b.payload}</pre>
      </div>
      <div className="card">
        <div className="row">
          <button type="button" className="btn ghost" data-testid="button-verify" disabled={busy || locked} onClick={() => runVerify(b)}>Recheck this record</button>
          <button type="button" className="btn" data-testid="button-grow" disabled={superseded || locked} onClick={() => grow(b)}>Add detail to this declaration</button>
        </div>
        {superseded && <div className="notice warn">This version was superseded; only the latest version can grow.</div>}
        {verify?.hash === b.record.record_hash && (verify.ok
          ? <div className="notice" data-testid="status-verify">Verified: record hash, payload, schema and version chain match.</div>
          : <div className="notice stop" data-testid="status-verify">{verify.errors.join("\n")}</div>)}
      </div>
    </>;
  }

  const meta = PANELS.find(p => p.id === panel)!;
  const idx = PANEL_IDS.indexOf(panel);

  return (
    <div className="app">
      <header className="top">
        <div className="brand"><img src={`${import.meta.env.BASE_URL}handshake.png`} width={56} height={56} alt="Handshake" />512 Handshake <small>LOCAL DECLARATION</small></div>
        <div className="spacer" />
        {integrity.status === "loading" ? <span className="badge" data-testid="status-integrity">Checking kernel…</span>
          : integrity.status === "pass" ? <span className="badge pass" data-testid="status-integrity">Kernel PASS</span>
          : <span className="badge stop" data-testid="status-integrity">STOP</span>}
        {integrity.status !== "loading" && <details className="integrity-details"><summary>Checksum</summary><code>{integrity.computed}</code></details>}
      </header>
      {integrity.status === "stop" && <div className="banner stop">STOP — kernel checksum mismatch. All inputs are disabled. Computed: <code>{integrity.computed}</code></div>}
      {loadError && <div className="banner stop" data-testid="text-load-error">{loadError} Inputs are disabled so nothing is overwritten.</div>}
      {saveError && <div className="banner warn" data-testid="text-save-error">Local save failed: {saveError}</div>}
      {demoId !== null && <div className="banner warn" data-testid="demo-banner">
        DEMO · Preset {demoId} — {DEMO_PRESETS.find(p => p.id === demoId)?.name}.
        {" "}Synthetic session; your saved workspace and bound history are untouched. Demo progress lasts until reload.
        {" "}Review, consent, and Bind are manual. <button type="button" className="btn ghost" onClick={leaveDemo}>Leave demo</button>
      </div>}

      <div className="layout">
        <nav className="rail">
          <h4>Declaration v{draft.version}</h4>
          {PANELS.map(p => (
            <button key={p.id} type="button" data-testid={`nav-panel-${p.id}`} className={`navbtn ${view === "form" && panel === p.id ? "on" : ""}`} onClick={() => openPanel(p.id as Panel)}>
              <span className="num">{p.id}</span><span className="lbl">{p.label}</span>
              <span className={`dot ${panelComplete(draft, p.id as Panel) ? "done" : ""}`} />
            </button>
          ))}
          <h4 style={{ marginTop: 28 }}>Bound history</h4>
          {records.length === 0 ? <div className="empty">Nothing bound yet.</div> :
            [...records].reverse().map(r => (
              <button key={r.record.record_hash} type="button" data-testid={`history-${r.version}`} className={`histitem ${view === "record" && selectedHash === r.record.record_hash ? "on" : ""}`}
                onClick={() => { setSelectedHash(r.record.record_hash); setView("record"); }}>
                Version {r.version} {isSuperseded(r) ? <span className="tag declined">SUPERSEDED</span> : <span className="tag added">CURRENT</span>}
                <div className="h">{r.record.record_hash.slice(0, 20)}…</div>
              </button>
            ))}
        </nav>

        <main className="main">
          {integrity.status === "loading" && <div className="card"><div className="skel" /><div className="skel" style={{ width: 260, marginTop: 10 }} /></div>}
          {launchMessage && <div className="notice" role="status" data-testid="launch-answers-message">{launchMessage}</div>}
          {error && <div className="notice stop" data-testid="text-error">{error}</div>}
          <fieldset className="lock" disabled={locked}>
            {view === "record" && selected ? renderRecord(selected) : <>
              <div className="eyebrow">{meta.id} · {meta.label}</div>
              <h1 className="headline" data-testid="text-panel-title">{meta.title}</h1>
              <p className="lede">{meta.description}</p>
              {panel === "IV" ? renderTerms() : panel === "VII" ? renderReview() : fieldsForPanel(panel, draft.added).map(renderField)}
              {panel !== "VII" && addableForPanel(panel).some(f => !draft.added.includes(f.id)) && (
                <details className="addable" data-testid="optional-details">
                  <summary className="btn ghost" data-testid="button-add-detail">More detail — voluntary. Declining is fine. Declaring more makes your agreement prove more.</summary>
                  <p className="sub">Only open these if you want to provide more detail. Leaving them declined is fine.</p>
                  {addableForPanel(panel).filter(f => !draft.added.includes(f.id)).map(renderField)}
                </details>
              )}
              <div className="pager">
                <button type="button" className="btn ghost" data-testid="button-prev" disabled={idx === 0} onClick={() => openPanel(PANEL_IDS[idx - 1])}>Previous</button>
                {idx < PANEL_IDS.length - 1 && <button type="button" className="btn" data-testid="button-next" onClick={() => openPanel(PANEL_IDS[idx + 1])}>Next: {PANEL_IDS[idx + 1]}</button>}
              </div>
            </>}
          </fieldset>
        </main>

        <aside className="aside">
          <h4>Canonical invariants</h4>
          <ol>{CANONICAL_INVARIANTS.map(i => <li key={i}>{i}</li>)}</ol>
        </aside>
      </div>
    </div>
  );
}
