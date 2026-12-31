"use client";

// The Electrical tab: outlets, lights, switches and plumbing hook-ups for the
// MEP sheet (owner, 2026-11-21). One button lays out the whole plan from the
// kitchen; then pieces are dragged in the top view, added from the buttons
// below, or deleted. The schedule details (maker, model, finish) are typed
// once per type and print in the lighting and MEP schedules.

import { useState } from "react";
import { MepLegendGlyph } from "@/components/drawing/MepSymbols";
import { MEP_KINDS, TAG_MEANING, addThreeWay, layoutMep, mepKey, mepOf, newMepItem, type MepData, type MepItem, type MepKind, type MepSpec } from "@/lib/mep";
import { roomShape } from "@/lib/geometry";
import type { DesignData } from "@/lib/types";
import { isBath } from "@/lib/bath";

type Preset = { kind: MepKind; tag?: string; name?: string };
const PALETTE: { title: string; items: Preset[] }[] = [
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

export type MepShow = "power" | "plumbing" | "all";
export const mepShown = (m: Pick<MepItem, "kind">, show: MepShow) => show === "all" || (MEP_KINDS[m.kind].group === "plumbing") === (show === "plumbing");

export function MepPanel({ show, setShow, design, apply, selectedId, setSelectedId, wall, flash }: {
  show: MepShow;
  setShow: (s: MepShow) => void;
  design: DesignData;
  apply: (fn: (d: DesignData) => DesignData) => void;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  wall: string | null;
  flash: (msg: string) => void;
}) {
  const mep = mepOf(design);
  const bath = isBath(design);
  const [notes, setNotes] = useState<string[]>([]);
  const setMep = (fn: (m: MepData) => MepData) => apply((d) => ({ ...d, mep: fn(mepOf(d)) }));
  const selected = mep.items.find((m) => m.id === selectedId) ?? null;
  const update = (patch: Partial<MepItem>) => selected && setMep((m) => ({ ...m, items: m.items.map((x) => (x.id === selected.id ? { ...x, ...patch } : x)) }));
  const switches = mep.items.filter((m) => m.kind === "switch");
  const seen = new Map<string, MepItem>();
  for (const m of mep.items) if (!seen.has(mepKey(m))) seen.set(mepKey(m), m);
  const keys = [...seen.entries()];
  const [openKey, setOpenKey] = useState<string | null>(null);
  const wallName = (id: string | null) => roomShape(design.room).walls.find((w) => w.id === id)?.label ?? "";

  const layout = () => {
    const r = layoutMep(design, uid);
    apply((d) => ({ ...d, mep: r.mep }));
    setNotes(r.notes);
    setSelectedId(null);
  };

  const addKind = ({ kind: k, tag }: Preset) => {
    const made = newMepItem(design, k, wall, uid);
    const it = tag ? { ...made, tag } : made;
    setMep((m) => ({ ...m, items: [...m.items, it] }));
    setSelectedId(it.id);
    flash(MEP_KINDS[k].mount === "wall" ? `Added to ${wallName(it.wall)}. Drag it along the wall to place it.` : "Added in the middle of the room. Drag it into place.");
  };

  const remove = () => {
    if (!selected) return;
    setMep((m) => ({
      ...m,
      items: m.items.filter((x) => x.id !== selected.id).map((x) => (x.controls ? { ...x, controls: x.controls.filter((c) => c !== selected.id) } : x)),
    }));
    setSelectedId(null);
  };

  const setControl = (sw: string, light: string, on: boolean) => setMep((m) => ({
    ...m,
    items: m.items.map((x) => (x.id !== sw ? x : { ...x, controls: on ? [...new Set([...(x.controls ?? []), light])] : (x.controls ?? []).filter((c) => c !== light) })),
  }));

  const setSpec = (key: string, patch: MepSpec) => setMep((m) => ({ ...m, specs: { ...m.specs, [key]: { ...(m.specs[key] ?? {}), ...patch } } }));

  const choice = (on: boolean) => `chip ${on ? "chip-on" : ""}`;

  return (
    <div className="panel-scroll stack">
      <div className="field">
        <span className="field-label">Show on the drawing</span>
        <div className="chips">
          {([["power", "Electrical & lights"], ["plumbing", "Plumbing"], ["all", "Both"]] as const).map(([v, label]) => (
            <button key={v} className={choice(show === v)} onClick={() => { setShow(v); setSelectedId(null); }}>{label}</button>
          ))}
        </div>
      </div>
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
      <p className="muted">{bath
        ? "Places the outlet by each sink, the lights, the exhaust fan, the shower and tub faucets, the water, the drains and the switches by the door."
        : "Places the counter and appliance outlets, the hook-ups, the lights and the switches by the door."} Pieces you added yourself stay.</p>
      {notes.length > 0 && (
        <div className="fill-notes">
          {notes.map((n, i) => <p key={i}>{n}</p>)}
          <button className="btn btn-secondary" onClick={() => setNotes([])}>OK</button>
        </div>
      )}

      {selected ? (
        <div className="stack mep-selected">
          <div className="mep-selected-head">
            <MepLegendGlyph kind={selected.kind} tag={selected.tag} />
            <b>{MEP_KINDS[selected.kind].name}</b>
          </div>
          {selected.wall && <span className="muted">On {wallName(selected.wall)}, {Math.round(selected.offset)}&quot; from its left end. Drag it to move it.</span>}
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
              <span className="muted">Tick two switches for a 3-way.</span>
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
                setSelectedId(r.id);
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
          <div className="chips">
            <button className="btn btn-secondary" onClick={remove}>Delete</button>
            <button className="btn btn-secondary" onClick={() => setSelectedId(null)}>Done</button>
          </div>
        </div>
      ) : (
        <span className="muted">Click a symbol in the top view to change or delete it. Wall pieces go on the wall picked above.</span>
      )}

      {PALETTE.filter((g) => g.items.some((k) => mepShown(k, show))).map((g) => (
        <div key={g.title} className="field">
          <span className="field-label">Add {g.title.toLowerCase()}</span>
          <div className="mep-palette">
            {g.items.map((k) => {
              const name = k.name ?? MEP_KINDS[k.kind].name;
              return (
                <button key={name} className="mep-add" onClick={() => addKind(k)} title={`Add: ${name}`}>
                  <MepLegendGlyph kind={k.kind} tag={k.tag ?? ""} />
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {keys.length > 0 && (
        <div className="field">
          <span className="field-label">Schedule details</span>
          <span className="muted">Typed once per type; they print in the lighting and MEP schedules.</span>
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
