"use client";

// The right panel for what is not a piece: the floor and wall finishes with
// their colors, a wall inside the room, and a note.

import { isPlank, layDirection, MATERIALS_FOR, MATERIAL_NAME, USE_NAME, finishesOf, type FinishEntry, type FinishUse, type Material } from "@/lib/finishes";
import { setNote, setPartition } from "@/lib/free";
import { partitionFaces, partitionLength } from "@/lib/geometry";
import type { DesignData, Partition, PlanNote } from "@/lib/types";
import { LengthInput } from "./LengthInput";

type Apply = (fn: (d: DesignData) => DesignData) => void;

const TILE: [string, string][] = [["White", "#F6F5F1"], ["Light gray", "#D5D6D4"], ["Cream", "#EDE4D3"], ["Beige", "#D8C7AE"], ["Taupe", "#A89A8A"], ["Gray", "#9A9DA0"], ["Charcoal", "#4A4D50"], ["Black", "#26282A"], ["Sage", "#A9B5A0"], ["Navy", "#34455C"], ["Terracotta", "#B9714F"]];
const WOOD: [string, string][] = [["White oak", "#DCC9A8"], ["Natural oak", "#CDAE82"], ["Honey", "#BC8A53"], ["Greige", "#B9AC9A"], ["Gray oak", "#A3A09A"], ["Chestnut", "#8A5A3A"], ["Walnut", "#64452F"], ["Espresso", "#3E2C22"]];
const PAINT: [string, string][] = [["White", "#FAFAF7"], ["Soft white", "#F3EFE4"], ["Cream", "#EFE6D0"], ["Greige", "#D6CEC0"], ["Light gray", "#DADCDB"], ["Sage", "#B7C2AD"], ["Light blue", "#C3D3DC"], ["Blush", "#E6CFC6"], ["Navy", "#34455C"], ["Forest green", "#3E5446"], ["Charcoal", "#4A4D50"], ["Black", "#26282A"]];
const CARPET: [string, string][] = [["Ivory", "#EAE4D6"], ["Beige", "#D3C4AC"], ["Taupe", "#A89A8A"], ["Light gray", "#CDCECC"], ["Gray", "#96999B"], ["Charcoal", "#55585B"], ["Navy", "#3B4A60"]];
export const MATERIAL_COLORS: Record<Material, [string, string][]> = { tile: TILE, stone: TILE, wood: WOOD, vinyl: WOOD, laminate: WOOD, carpet: CARPET, paint: PAINT, other: TILE };

/** A finish as first put down: its first color, and a common size for the pattern. */
export function newFinish(material: Material, prev?: FinishEntry): FinishEntry {
  const [color, hex] = MATERIAL_COLORS[material][material === "paint" ? 5 : 1];
  const plank = isPlank(material);
  const size = ["paint", "carpet", "other"].includes(material) ? undefined : plank ? { w: 7, l: 48 } : { w: 12, l: 24 };
  return prev?.material === material ? { ...prev, hex: prev.hex ?? hex, color: prev.color ?? color } : { material, color, hex, size, direction: prev?.direction };
}

export function SurfaceInspector({ design, use, apply, remove }: { design: DesignData; use: FinishUse; apply: Apply; remove: () => void }) {
  const e = finishesOf(design).uses[use];
  const set = (next: FinishEntry) => apply((d) => { const f = finishesOf(d); return { ...d, finishes: { ...f, uses: { ...f.uses, [use]: next } } }; });
  const plank = !!e && isPlank(e.material);
  return (
    <div className="inspector">
      <div className="insp-head"><div className="insp-label">{USE_NAME[use]}</div></div>
      <div className="field">
        <span className="field-label">Material</span>
        <div className="chips">{MATERIALS_FOR[use].map((m) => <button key={m} className={`chip ${e?.material === m ? "chip-on" : ""}`} onClick={() => set(newFinish(m, e))}>{MATERIAL_NAME[m]}</button>)}</div>
      </div>
      {e && (
        <>
          <div className="field">
            <span className="field-label">Color</span>
            <div className="swatch-grid">
              {MATERIAL_COLORS[e.material].map(([name, hex]) => (
                <button key={name} className={`swatch-btn ${e.hex === hex ? "swatch-on" : ""}`} onClick={() => set({ ...e, hex, color: name })}>
                  <span className="swatch" style={{ width: 22, height: 22, background: hex }} /><span>{name}</span>
                </button>
              ))}
              <label className="swatch-btn">
                <input type="color" className="swatch-pick" value={e.hex ?? "#FFFFFF"} onChange={(ev) => set({ ...e, hex: ev.target.value })} /><span>Any color</span>
              </label>
            </div>
          </div>
          <label className="field">
            <span className="field-label">Color or product name</span>
            <input className="input" value={e.color ?? ""} onChange={(ev) => set({ ...e, color: ev.target.value })} />
          </label>
          {e.size && (
            <div className="grid2">
              <LengthInput id="sf-w" label={plank ? "Plank width" : "Tile width"} value={e.size.w} min={0.5} max={120} onChange={(w) => set({ ...e, size: { w, l: e.size!.l } })} />
              <LengthInput id="sf-l" label={plank ? "Plank length" : "Tile length"} value={e.size.l} min={0.5} max={120} onChange={(l) => set({ ...e, size: { w: e.size!.w, l } })} />
            </div>
          )}
          {use === "floor" && e.size && e.size.w !== e.size.l && (
            <div className="field">
              <span className="field-label">Direction</span>
              <div className="chips">
                {(["horizontal", "vertical"] as const).map((dir) => (
                  <button key={dir} className={`chip ${layDirection(e) === dir ? "chip-on" : ""}`} aria-pressed={layDirection(e) === dir} onClick={() => set({ ...e, direction: dir })}>{dir === "horizontal" ? "Horizontal" : "Vertical"}</button>
                ))}
              </div>
            </div>
          )}
          <div className="insp-actions"><button className="btn btn-danger" onClick={remove}>Remove</button></div>
        </>
      )}
    </div>
  );
}

export function PartitionInspector({ p, design, apply, remove }: { p: Partition; design: DesignData; apply: Apply; remove: () => void }) {
  const [f] = partitionFaces(design, p);
  const len = partitionLength(p);
  const set = (patch: Partial<Partition>) => apply((d) => setPartition(d, { ...p, ...patch }));
  return (
    <div className="inspector">
      <div className="insp-head"><div className="insp-label">{f.label}</div></div>
      <div className="grid2">
        <LengthInput id="pt-l" label="Length" value={len} min={1} max={1200} onChange={(v) => set({ x1: p.x0 + f.u.x * v, y1: p.y0 + f.u.y * v })} />
        <LengthInput id="pt-t" label="Thickness" value={p.thickness} min={1} max={16} onChange={(v) => set({ thickness: v })} />
      </div>
      <div className="field">
        <span className="field-label">For the construction plan</span>
        <div className="chips">
          {(["new", "existing"] as const).map((s) => <button key={s} className={`chip ${(p.status ?? "existing") === s ? "chip-on" : ""}`} onClick={() => set({ status: s })}>{s === "new" ? "New" : "Existing, stays"}</button>)}
        </div>
      </div>
      <div className="insp-actions"><button className="btn btn-danger" onClick={remove}>Remove</button></div>
    </div>
  );
}

export function NoteInspector({ note, no, apply, remove }: { note: PlanNote; no: number; apply: Apply; remove: () => void }) {
  const len = Math.hypot((note.tx ?? 0) - (note.x ?? 0), (note.ty ?? 0) - (note.y ?? 0));
  return (
    <div className="inspector">
      <div className="insp-head"><div className="insp-label">{note.kind === "key" ? `Note ${no}` : note.kind === "text" ? "Words on the plan" : "Measurement"}</div></div>
      {note.kind === "dim" ? (
        <LengthInput id="nt-l" label="Length" value={len} min={1} max={1200} onChange={(v) => apply((d) => setNote(d, note.id, { tx: note.x! + ((note.tx! - note.x!) / len) * v, ty: note.y! + ((note.ty! - note.y!) / len) * v }))} />
      ) : (
        <label className="field">
          <span className="field-label">What it says</span>
          <textarea className="input" rows={5} autoFocus value={note.text} onChange={(e) => apply((d) => setNote(d, note.id, { text: e.target.value }))} />
        </label>
      )}
      <div className="insp-actions"><button className="btn btn-danger" onClick={remove}>Remove</button></div>
    </div>
  );
}
