"use client";

// The settings only a shower or a tub has: how you get in, the curb, drain,
// bench, niche and plumbing wall, and where a tub's faucet stands.

import { showerOf, showerSides } from "@/lib/bath";
import { defaultTubFaucet, defaultTubShower } from "@/lib/fixtures";
import type { DesignData, PlacedItem, ShowerSpec, TubFaucet } from "@/lib/types";
import { ENTRIES } from "./BathWizard";
import { LengthInput } from "./LengthInput";

export function FixtureInspector({ item, design, update }: { item: PlacedItem; design: DesignData; update: (p: Partial<PlacedItem>) => void }) {
  if (item.style !== "shower" && item.style !== "bathtub") return null;
  const tub = item.style === "bathtub";
  const sp = showerOf(item);
  const sides = showerSides(design, item);
  const set = (patch: Partial<ShowerSpec>) => update({ shower: { ...sp, ...patch } });
  const fc = item.tubFaucet ?? defaultTubFaucet(item);
  const setFc = (patch: Partial<TubFaucet>) => update({ tubFaucet: { ...fc, ...patch } });
  const chips = <T extends string>(label: string, value: T | null, options: readonly (readonly [T, string])[], on: (v: T) => void) => (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="chips">{options.map(([v, text]) => <button key={v} className={`chip ${value === v ? "chip-on" : ""}`} onClick={() => on(v)}>{text}</button>)}</div>
    </div>
  );
  const SIDES = [["left", "Left"], ["right", "Right"], ["back", "Back"]] as const;
  return (
    <>
      {tub && (
        <label className="wiz-check">
          <input type="checkbox" checked={!!item.shower} onChange={(e) => update({ shower: e.target.checked ? defaultTubShower() : null })} /> Shower over the tub
        </label>
      )}
      {tub && !item.shower && (
        <>
          {chips("Tub faucet", fc.mount, [["floor", "Floor-mounted"], ["wall", "On the wall"], ["deck", "On the tub"]] as const, (v) => setFc({ mount: v }))}
          {fc.mount !== "wall" && chips("Faucet spot", fc.at ? null : fc.side, [...SIDES, ["front", "Front"]] as const, (v) => setFc({ side: v, at: undefined }))}
        </>
      )}
      {(!tub || item.shower) && (
        <>
          {chips("How you get in", sp.entry, ENTRIES, (v) => set({ entry: v }))}
          {(sp.entry === "door" || sp.entry === "open") && <LengthInput id="sh-door" label="Clear opening" value={sp.doorWidth} min={12} max={72} onChange={(v) => set({ doorWidth: v })} hint={'At least 22"'} />}
          {!tub && chips("Threshold", sp.curb ? "curb" : "flat", [["curb", "Curb"], ["flat", "Curbless"]] as const, (v) => set({ curb: v === "curb" }))}
          {!tub && chips("Drain", sp.drain, [["center", "Center"], ["linear", "Linear"]] as const, (v) => set({ drain: v }))}
          {!tub && chips("Bench", sp.seat, [["none", "None"], ...SIDES] as const, (v) => set({ seat: v }))}
          {chips("Shower head and valve on", sp.plumbing, SIDES, (v) => set({ plumbing: v }))}
          {chips("Niche on", sp.niche?.wall ?? "none", [["none", "None"], ...SIDES] as const, (v) => set({ niche: v === "none" ? null : { width: 24, height: 12, bottom: 48, ...(sp.niche ?? {}), wall: v } }))}
          {sp.niche && (
            <div className="grid2">
              <LengthInput id="sh-nw" label="Niche width" value={sp.niche.width} min={4} max={72} onChange={(v) => set({ niche: { ...sp.niche!, width: v } })} />
              <LengthInput id="sh-nh" label="Niche height" value={sp.niche.height} min={4} max={60} onChange={(v) => set({ niche: { ...sp.niche!, height: v } })} />
              <LengthInput id="sh-nb" label="Floor to niche" value={sp.niche.bottom} min={0} max={84} onChange={(v) => set({ niche: { ...sp.niche!, bottom: v } })} />
            </div>
          )}
          <label className="wiz-check"><input type="checkbox" checked={sp.handShower} onChange={(e) => set({ handShower: e.target.checked })} /> Hand shower</label>
          {sides.left !== "room" && chips("Left end is", sp.left, [["glass", "Glass"], ["wall", "A new wall"]] as const, (v) => set({ left: v }))}
          {sides.right !== "room" && chips("Right end is", sp.right, [["glass", "Glass"], ["wall", "A new wall"]] as const, (v) => set({ right: v }))}
          <div className="grid2">
            <LengthInput id="sh-hh" label="Shower head height" value={sp.headHeight} min={48} max={design.room.ceiling} maxIs="the ceiling height" onChange={(v) => set({ headHeight: v })} />
            <LengthInput id="sh-vh" label="Valve height" value={sp.valveHeight} min={20} max={72} onChange={(v) => set({ valveHeight: v })} />
            <LengthInput id="sh-tt" label="Tile up to" value={sp.tileTop ?? design.room.ceiling} min={48} max={design.room.ceiling} maxIs="the ceiling height" onChange={(v) => set({ tileTop: v >= design.room.ceiling ? null : v })} />
          </div>
        </>
      )}
    </>
  );
}
