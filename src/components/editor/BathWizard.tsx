"use client";

// The bathroom and shower wizard: the same plain steps and big buttons as the
// kitchen wizard. The room it builds is an ordinary design, changed after like
// any other.

import { useMemo, useState } from "react";
import { buildBath, defaultBathSpec, type BathSpec, type Bathing, type SinkChoice } from "@/lib/bath-wizard";
import { FIXTURE_LINE } from "@/lib/fixtures";
import type { Catalog, DesignData, ShowerSpec } from "@/lib/types";
import { WizardLength } from "./KitchenWizard";

const BATHING: [Bathing, string][] = [["tub_shower", "Tub with a shower over it"], ["shower", "Stand-up shower"], ["freestanding", "Freestanding tub"], ["both", "Freestanding tub and a stand-up shower"], ["none", "No tub or shower"]];
const SINKS: [SinkChoice, string][] = [["single", "One vanity"], ["double", "Two vanities"], ["pedestal", "Pedestal sink"], ["none", "No sink"]];
export const ENTRIES: [ShowerSpec["entry"], string][] = [["door", "Glass door"], ["sliding", "Sliding glass"], ["open", "Open, fixed glass"], ["curtain", "Curtain"]];

export function BathWizard({ type, design, catalog, onDone, onClose }: {
  type: BathSpec["type"]; design: DesignData; catalog: Catalog;
  onDone: (design: DesignData, notes: string[]) => void; onClose: () => void;
}) {
  const alone = type === "shower";
  const [at, setAt] = useState(0);
  const [spec, setSpec] = useState<BathSpec>(() => defaultBathSpec(type, { lineId: design.lineId, finishId: design.finishId, countertopId: design.countertopId }));
  const set = (patch: Partial<BathSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const stall = spec.bathing === "shower" || spec.bathing === "both";
  const steps = alone ? ["Size", "Shower"] : ["Size and door", "Fixtures", ...(stall ? ["Shower"] : []), "Look"];
  const step = steps[Math.min(at, steps.length - 1)];
  const lines = useMemo(() => catalog.lines.filter((l) => l.id !== FIXTURE_LINE && catalog.products.some((p) => p.line_id === l.id && p.category === "vanity" && p.placeable)), [catalog]);
  const lineId = spec.lineId && lines.some((l) => l.id === spec.lineId) ? spec.lineId : (lines[0]?.id ?? null);
  const finishes = catalog.finishes.filter((f) => f.line_id === lineId);
  const choice = (on: boolean) => `wiz-choice ${on ? "wiz-choice-on" : ""}`;
  const what = alone ? "shower" : "bathroom";

  const build = () => {
    const makeId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));
    const r = buildBath(design, catalog, { ...spec, lineId }, makeId);
    onDone(r.design, r.notes);
  };

  return (
    <div className="preview-back wiz-back" role="dialog" aria-modal="true" aria-label={`${what} wizard`}>
      <div className="preview-bar">
        <div>
          <div className="preview-title">{alone ? "Shower wizard" : "Bathroom wizard"}</div>
          <div className="muted">Step {at + 1} of {steps.length}: {step}. You can change everything afterwards.</div>
        </div>
        <div className="preview-actions"><button className="btn btn-secondary" onClick={onClose}>Cancel</button></div>
      </div>
      <div className="wiz-body">
        <ol className="wiz-steps" aria-label="Steps">{steps.map((s, i) => <li key={s} className={i === at ? "on" : i < at ? "done" : ""}>{s}</li>)}</ol>

        {(step === "Size" || step === "Size and door") && (
          <section className="wiz-section">
            <h2>{alone ? "How big is the shower inside?" : "How big is the bathroom?"}</h2>
            <div className="wiz-fields">
              <WizardLength label={alone ? "Width, side to side" : "Wall A (the top wall)"} value={spec.width} onChange={(v) => set({ width: v })} />
              <WizardLength label={alone ? "Depth, front to back" : "Wall B (the right wall)"} value={spec.depth} onChange={(v) => set({ depth: v })} />
              <WizardLength label="Ceiling height" value={spec.ceiling} onChange={(v) => set({ ceiling: v })} />
            </div>
            {!alone && (
              <>
                <h2>Which wall is the door on?</h2>
                <div className="wiz-row">
                  {["A", "B", "C", "D"].map((w) => (
                    <button key={w} className={choice(spec.door?.wall === w)} onClick={() => set({ door: { wall: w, at: spec.door?.at ?? "right", width: spec.door?.width ?? 30 } })}>
                      Wall {w} ({{ A: "top", B: "right", C: "bottom", D: "left" }[w]})
                    </button>
                  ))}
                  <button className={choice(!spec.door)} onClick={() => set({ door: null })}>No door to show</button>
                </div>
                {spec.door && (
                  <div className="wiz-row">
                    {(["left", "center", "right"] as const).map((a) => <button key={a} className={choice(spec.door!.at === a)} onClick={() => set({ door: { ...spec.door!, at: a } })}>{a === "center" ? "In the middle" : `Near the ${a} end`}</button>)}
                    <label className="field"><span className="field-label">Door width</span>
                      <select className="input" value={spec.door.width} onChange={(e) => set({ door: { ...spec.door!, width: Number(e.target.value) } })}>
                        {[24, 28, 30, 32, 36].map((w) => <option key={w} value={w}>{w}&quot;</option>)}
                      </select>
                    </label>
                  </div>
                )}
                <p className="muted">Left and right are as you stand in the room facing that wall.</p>
              </>
            )}
          </section>
        )}

        {step === "Fixtures" && (
          <section className="wiz-section">
            <h2>Tub or shower?</h2>
            <div className="wiz-row">{BATHING.map(([k, label]) => <button key={k} className={choice(spec.bathing === k)} onClick={() => set({ bathing: k })}>{label}</button>)}</div>
            <h2>Sink?</h2>
            <div className="wiz-row">{SINKS.map(([k, label]) => <button key={k} className={choice(spec.sink === k)} onClick={() => set({ sink: k })}>{label}</button>)}</div>
            <label className="wiz-check"><input type="checkbox" checked={spec.toilet} onChange={(e) => set({ toilet: e.target.checked })} /> Toilet</label>
          </section>
        )}

        {step === "Shower" && (
          <section className="wiz-section">
            <h2>How do you get in?</h2>
            <div className="wiz-row">{ENTRIES.map(([k, label]) => <button key={k} className={choice(spec.entry === k)} onClick={() => set({ entry: k })}>{label}</button>)}</div>
            <h2>Curb and drain</h2>
            <div className="wiz-row">
              <button className={choice(spec.curb)} onClick={() => set({ curb: true })}>With a curb</button>
              <button className={choice(!spec.curb)} onClick={() => set({ curb: false })}>Curbless, walk straight in</button>
              <button className={choice(spec.drain === "center")} onClick={() => set({ drain: "center" })}>Center drain</button>
              <button className={choice(spec.drain === "linear")} onClick={() => set({ drain: "linear" })}>Linear drain</button>
            </div>
            <h2>Bench</h2>
            <div className="wiz-row">{(["none", "left", "right", "back"] as const).map((k) => <button key={k} className={choice(spec.seat === k)} onClick={() => set({ seat: k })}>{k === "none" ? "No bench" : `On the ${k} wall`}</button>)}</div>
            <label className="wiz-check"><input type="checkbox" checked={spec.niche} onChange={(e) => set({ niche: e.target.checked })} /> Niche for shampoo</label>
            <label className="wiz-check"><input type="checkbox" checked={spec.handShower} onChange={(e) => set({ handShower: e.target.checked })} /> Hand shower</label>
          </section>
        )}

        {step === "Look" && (
          <section className="wiz-section">
            {lines.length > 0 && <>
              <h2>Vanity line</h2>
              <div className="wiz-row">{lines.map((l) => <button key={l.id} className={choice(lineId === l.id)} onClick={() => set({ lineId: l.id, finishId: null })}>{l.name}</button>)}</div>
              <h2>Vanity color</h2>
              <div className="wiz-swatches">
                {finishes.map((f) => (
                  <button key={f.id} className={choice((spec.finishId ?? finishes[0]?.id) === f.id)} onClick={() => set({ finishId: f.id })}>
                    <span className="wiz-swatch" style={{ background: f.image_url ? `center / cover url(${f.image_url})` : f.color_hex }} /><span>{f.name}</span>
                  </button>
                ))}
              </div>
            </>}
            <h2>Countertop</h2>
            <div className="wiz-swatches">
              {catalog.countertops.map((c) => (
                <button key={c.id} className={choice((spec.countertopId ?? catalog.countertops[0]?.id) === c.id)} onClick={() => set({ countertopId: c.id })}>
                  <span className="wiz-swatch" style={{ background: c.image_url ? `center / cover url(${c.image_url})` : c.color_hex }} /><span>{c.name}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {design.items.length > 0 && at === steps.length - 1 && <p className="wiz-warn">This replaces the layout already in this design. Undo brings it back.</p>}
        <div className="wiz-nav">
          <button className="btn btn-secondary wiz-big" disabled={at === 0} onClick={() => setAt((s) => s - 1)}>Back</button>
          {at < steps.length - 1
            ? <button className="btn btn-primary wiz-big" onClick={() => setAt((s) => s + 1)}>Next</button>
            : <button className="btn btn-primary wiz-big" onClick={build}>Build my {what}</button>}
        </div>
      </div>
    </div>
  );
}
