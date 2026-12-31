"use client";

// The Electrical tab: outlets, lights, switches and plumbing hook-ups for the
// MEP sheet (owner, 2026-11-21). One button lays out the whole plan from the
// kitchen; then pieces are dragged in the top view, added from the buttons
// below, or deleted. The schedule details (maker, model, finish) are typed
// once per type and print in the lighting and MEP schedules.

import { useState } from "react";
import { MepLegendGlyph } from "@/components/drawing/MepSymbols";
import { MEP_KINDS, TAG_MEANING, addThreeWay, layoutMep, mepKey, mepOf, type MepData, type MepItem, type MepKind, type MepSpec } from "@/lib/mep";
import { runLabel } from "@/lib/geometry";
import type { DesignData } from "@/lib/types";
import { isBath } from "@/lib/bath";

export type Preset = { kind: MepKind; tag?: string; name?: string };
export const PALETTE: { title: string; items: Preset[] }[] = [
  { title: "Lights", items: [{ kind: "recessed" }, { kind: "sconce" }, { kind: "pendant" }, { kind: "ceiling_light" }, { kind: "undercabinet" }] },
  { title: "Switches", items: [{ kind: "switch", name: "Switch" }, { kind: "switch", tag: "3", name: "3-way switch" }, { kind: "switch", tag: "DM", name: "Dimmer switch" }] },
  { title: "Outlets and plugs", items: [
    { kind: "duplex", name: "Outlet (plug)" }, { kind: "duplex", tag: "GFCI", name: "GFCI outlet (near water)" }, { kind: "r240", name: "240V outlet" },
    { kind: "duplex_switched", name: "Switched outlet" }, { kind: "hardwired", name: "Hard-wired connection" }, { kind: "junction" }, { kind: "data", name: "Data / internet" },
  ] },
  { title: "Fans, air and safety", items: [{ kind: "vent_fan" }, { kind: "ceiling_fan" }, { kind: "exhaust", name: "Hood exhaust duct" }, { kind: "register" }, { kind: "thermostat" }, { kind: "smoke" }] },
  { title: "Plumbing and gas", items: [
    { kind: "supply_valve", name: "Water supply" }, { kind: "drain" }, { kind: "shower_valve" }, { kind: "shower_head" }, { kind: "tub_faucet" }, { kind: "disposal" }, { kind: "gas_valve", name: "Gas shut-off" },
  ] },
];

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));

/** Lights, fans and switched outlets: what a switch can turn on. */
const switchable = (m: MepItem) => (MEP_KINDS[m.kind].group === "lighting" && m.kind !== "switch") || m.kind === "vent_fan" || m.kind === "ceiling_fan" || m.kind === "duplex_switched";

type Apply = (fn: (d: DesignData) => DesignData) => void;
const choice = (on: boolean) => `chip ${on ? "chip-on" : ""}`;

/** Under the plugs and lights in the menu: the whole layout in one click, and the schedule details. */
export function MepOptions({ design, apply }: { design: DesignData; apply: Apply }) {
  const mep = mepOf(design);
  const bath = isBath(design);
  const [notes, setNotes] = useState<string[]>([]);
  const setMep = (fn: (m: MepData) => MepData) => apply((d) => ({ ...d, mep: fn(mepOf(d)) }));
  const seen = new Map<string, MepItem>();
  for (const m of mep.items) if (!seen.has(mepKey(m))) seen.set(mepKey(m), m);
  const keys = [...seen.entries()];
  const [openKey, setOpenKey] = useState<string | null>(null);
  const layout = () => {
    const r = layoutMep(design, uid);
    apply((d) => ({ ...d, mep: r.mep }));
    setNotes(r.notes);
  };

  const setSpec = (key: string, patch: MepSpec) => setMep((m) => ({ ...m, specs: { ...m.specs, [key]: { ...(m.specs[key] ?? {}), ...patch } } }));

  return (
    <div className="stack">
      {!bath && <><div className="field">
        <span className="field-label">The range runs on</span>
        <div className="chips">
          <button className={choice(mep.rangeFuel === "gas")} onClick={() => setMep((m) => ({ ...m, rangeFuel: "gas" }))}>Gas</button>
          <button className={choice(mep.rangeFuel === "electric")} onClick={() => setMep((m) => ({ ...m, rangeFuel: "electric" }))}>Electric</button>
        </div>
      </div>
      <label className="wiz-check">
        <input type="checkbox" checked={mep.disposal} onChange={(e) => setMep((m) => ({ ...m, disposal: e.target.checked }))} /> Garbage disposal in the sink
      </label></>}
      <button className="btn btn-primary btn-fill" onClick={layout}>
        {mep.items.some((m) => m.auto) ? "Lay out again" : "Lay out outlets, lights and plumbing"}
      </button>
      {notes.length > 0 && (
        <div className="fill-notes">
          {notes.map((n, i) => <p key={i}>{n}</p>)}
          <button className="btn btn-secondary" onClick={() => setNotes([])}>OK</button>
        </div>
      )}

      {keys.length > 0 && (
        <div className="field">
          <span className="field-label">Schedule details</span>
          {keys.map(([k, m]) => {
            const sp = mep.specs[k] ?? {};
            const open = openKey === k;
            return (
              <div key={k} className="mep-spec">
                <button className="mep-spec-head" onClick={() => setOpenKey(open ? null : k)} aria-expanded={open}>
                  <MepLegendGlyph kind={m.kind} tag={m.tag} />
                  <span>{MEP_KINDS[m.kind].name}{m.tag ? ` ${m.tag}` : ""}</span>
                  <span className="muted">{sp.manufacturer || sp.product ? "filled in" : "add details"}</span>
                </button>
                {open && (
                  <div className="stack">
                    {([
                      ["description", "Description"], ["manufacturer", "Manufacturer (full name)"], ["product", "Product no."],
                      ["finish", "Color / finish"], ...(MEP_KINDS[m.kind].schedule === "lighting" && m.kind !== "switch" ? [["kelvin", "Kelvin / CRI"]] : []),
                      ["notes", "Notes"], ["suppliedBy", "Supplied by"], ["installedBy", "Installed by"],
                    ] as [keyof MepSpec, string][]).map(([f, label]) => (
                      <label key={f} className="field">
                        <span className="field-label">{label}</span>
                        <input className="input" value={sp[f] ?? ""} onChange={(e) => setSpec(k, { [f]: e.target.value })} />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** The right panel for a plug, switch, light, fan or plumbing symbol. */
export function MepInspector({ design, apply, item: selected, onSelect, flash, remove }: {
  design: DesignData; apply: Apply; item: MepItem; onSelect: (id: string) => void; flash: (msg: string) => void; remove: () => void;
}) {
  const mep = mepOf(design);
  const setMep = (fn: (m: MepData) => MepData) => apply((d) => ({ ...d, mep: fn(mepOf(d)) }));
  const update = (patch: Partial<MepItem>) => setMep((m) => ({ ...m, items: m.items.map((x) => (x.id === selected.id ? { ...x, ...patch } : x)) }));
  const switches = mep.items.filter((m) => m.kind === "switch");
  const wallName = (id: string | null) => (id ? runLabel(design, id) : "");
  const setControl = (sw: string, light: string, on: boolean) => setMep((m) => ({
    ...m,
    items: m.items.map((x) => (x.id !== sw ? x : { ...x, controls: on ? [...new Set([...(x.controls ?? []), light])] : (x.controls ?? []).filter((c) => c !== light) })),
  }));
  return (
    <div className="inspector">
      <div className="insp-head mep-selected-head">
        <MepLegendGlyph kind={selected.kind} tag={selected.tag} />
        <div className="insp-label">{MEP_KINDS[selected.kind].name}</div>
      </div>
          {selected.wall && <span className="muted">On {wallName(selected.wall)}, {Math.round(selected.offset)}&quot; from its left end</span>}
          <label className="field">
            <span className="field-label">Type mark</span>
            <input className="input" value={selected.tag} placeholder="For example GFCI, DW, R1" onChange={(e) => update({ tag: e.target.value.toUpperCase().slice(0, 8) })} />
            {TAG_MEANING[selected.tag] && <span className="muted">{TAG_MEANING[selected.tag]}</span>}
          </label>
          <label className="field">
            <span className="field-label">Where (height or place)</span>
            <input className="input" value={selected.aff} placeholder={`For example 48" AFF`} onChange={(e) => update({ aff: e.target.value })} />
          </label>
          {selected.kind === "undercabinet" && (
            <label className="field">
              <span className="field-label">Length (inches)</span>
              <input className="input" inputMode="decimal" value={selected.length ?? 24} onChange={(e) => update({ length: Math.max(6, Number(e.target.value) || 24) })} />
            </label>
          )}
          {selected.kind === "exhaust" && (
            <label className="field">
              <span className="field-label">Duct runs</span>
              <input className="input" value={selected.note ?? ""} onChange={(e) => update({ note: e.target.value })} />
            </label>
          )}
          {switchable(selected) && switches.length > 0 && (
            <div className="field">
              <span className="field-label">Turned on by</span>
              {switches.map((sw, i) => (
                <label key={sw.id} className="wiz-check">
                  <input type="checkbox" checked={sw.controls?.includes(selected.id) ?? false} onChange={(e) => setControl(sw.id, selected.id, e.target.checked)} />
                  Switch {i + 1} on {wallName(sw.wall)}{sw.tag ? ` (${sw.tag === "3" ? "3-way" : sw.tag})` : ""}
                </label>
              ))}
            </div>
          )}
          {selected.kind === "switch" && (
            <>
              <div className="field">
                <span className="field-label">Kind of switch</span>
                <div className="chips">
                  {([["", "Single"], ["3", "3-way"], ["DM", "Dimmer"]] as const).map(([t, label]) => (
                    <button key={t} className={choice(selected.tag === t)} onClick={() => update({ tag: t })}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="field-label">This switch turns on</span>
                {mep.items.filter(switchable).map((m, i) => (
                  <label key={m.id} className="wiz-check">
                    <input type="checkbox" checked={selected.controls?.includes(m.id) ?? false} onChange={(e) => setControl(selected.id, m.id, e.target.checked)} />
                    {i + 1}. {MEP_KINDS[m.kind].name}{m.tag ? ` ${m.tag}` : ""}{m.wall ? `, ${wallName(m.wall)}` : ""}
                  </label>
                ))}
              </div>
              <button className="btn btn-secondary" onClick={() => {
                const r = addThreeWay(design, selected, uid);
                apply((d) => ({ ...d, mep: r.mep }));
                onSelect(r.id);
                flash("Added the second switch for the same lights. Drag it where it goes.");
              }}>Add a second switch (3-way)</button>
            </>
          )}
          <div className="field">
            <span className="field-label">For the permit plan</span>
            <div className="chips">
              <button className={choice(!selected.existing)} onClick={() => update({ existing: undefined })}>New</button>
              <button className={choice(!!selected.existing)} onClick={() => update({ existing: true })}>Existing, stays</button>
            </div>
          </div>
          <div className="insp-actions"><button className="btn btn-danger" onClick={remove}>Remove</button></div>
    </div>
  );
}
