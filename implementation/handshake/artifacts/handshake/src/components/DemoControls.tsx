import { DEMO_PRESETS, type DemoId } from "../demo-presets";

export function DemoControls({ active, busy, onSelect, onExit }: {
  active: DemoId | null; busy: boolean; onSelect: (id: DemoId) => void; onExit: () => void;
}) {
  return <section className="demo-controls" aria-label="Demo presets">
    <h4>Demo presets</h4>
    <div className="sub">Synthetic answers only. Review and Bind remain manual.</div>
    {DEMO_PRESETS.map(p => <button key={p.id} type="button" className={`demo-trigger ${active === p.id ? "on" : ""}`}
      data-testid={`preset-${p.id}`} title={`${p.description} · expected ${p.expected}`} disabled={busy}
      aria-pressed={active === p.id} onClick={() => onSelect(p.id)}>
      Preset {p.id} · {p.name}
    </button>)}
    {active && <button className="demo-trigger" type="button" data-testid="exit-demo" disabled={busy} onClick={onExit}>Leave demo · restore my workspace</button>}
  </section>;
}
