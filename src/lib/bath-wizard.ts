// The bathroom and shower wizard's engine: tries the fixtures around the room,
// biggest first, and keeps the first arrangement with nothing wrong in it
// (findProblems: clearances, doors, windows, overlaps). What does not fit is
// left out and said so. Pure functions, like the kitchen wizard's.

import { itemFromProduct } from "./fill";
import { FIXTURES, defaultShower, defaultTubShower, withFixtureParts } from "./fixtures";
import { showerSides, sinkCenter, toiletRoom } from "./bath";
import { findProblems, roomShape } from "./geometry";
import { rectangleRoom, type Catalog, type DesignData, type Opening, type PlacedItem, type Product, type RoomType, type ShowerSpec } from "./types";

export type Bathing = "shower" | "tub_shower" | "freestanding" | "both" | "none";
export type SinkChoice = "single" | "double" | "pedestal" | "none";

export interface BathSpec {
  type: Exclude<RoomType, "kitchen">;
  /** Wall A and Wall B. For a shower on its own, the shower's own inside width and depth. */
  width: number;
  depth: number;
  ceiling: number;
  door: { wall: string; at: "left" | "center" | "right"; width: number } | null;
  bathing: Bathing;
  sink: SinkChoice;
  toilet: boolean;
  entry: ShowerSpec["entry"];
  curb: boolean;
  drain: ShowerSpec["drain"];
  seat: ShowerSpec["seat"];
  niche: boolean;
  handShower: boolean;
  lineId: string | null;
  finishId: string | null;
  countertopId: string | null;
}

export const defaultBathSpec = (type: BathSpec["type"], keep: Partial<BathSpec> = {}): BathSpec => ({
  type, width: type === "shower" ? 60 : 96, depth: type === "shower" ? 36 : 60, ceiling: 96,
  door: type === "shower" ? null : { wall: "D", at: "right", width: 30 },
  bathing: type === "shower" ? "shower" : "tub_shower", sink: "single", toilet: true,
  entry: "door", curb: true, drain: "center", seat: "none", niche: true, handShower: false,
  lineId: null, finishId: null, countertopId: null, ...keep,
});

const fx = (id: string) => FIXTURES.find((p) => p.id === `fx-${id}`)!;

function showerFrom(spec: BathSpec, tub: boolean): ShowerSpec {
  const base = tub ? defaultTubShower() : defaultShower({ entry: spec.entry, curb: spec.curb, drain: spec.drain, seat: spec.seat });
  return { ...base, handShower: spec.handShower, niche: spec.niche ? base.niche : null };
}

type Try = { p: Product; width?: number; depth?: number };
type Step = { name: string; tries: Try[]; shower?: (it: PlacedItem) => ShowerSpec | null };

export function buildBath(base: DesignData, catalog: Catalog, spec: BathSpec, makeId: () => string): { design: DesignData; notes: string[] } {
  const notes: string[] = [];
  const alone = spec.type === "shower";
  // a shower on its own: the shower between its walls, open at the front, with floor to stand on
  const room = alone ? rectangleRoom(spec.width, spec.depth + 30, spec.ceiling) : rectangleRoom(spec.width, spec.depth, spec.ceiling);
  if (alone) room.walls[2].open = true;
  const openings: Opening[] = [];
  if (spec.door && !alone) {
    const len = spec.door.wall === "A" || spec.door.wall === "C" ? spec.width : spec.depth;
    const w = Math.min(spec.door.width, len - 4);
    const at = spec.door.at === "left" ? 3 : spec.door.at === "right" ? len - w - 3 : (len - w) / 2;
    openings.push({ id: makeId(), wall: spec.door.wall, type: "door", offset: Math.max(0, at), width: w, height: 80, sill: 0, hinge: spec.door.at === "right" ? "right" : "left" });
  }
  let design: DesignData = {
    ...base, roomType: spec.type, room, openings, items: [], islands: [], soffits: [], mep: undefined,
    lineId: spec.lineId ?? base.lineId, finishId: spec.finishId, countertopId: spec.countertopId ?? base.countertopId,
  };
  const make = (t: Try, run: string, offset: number): PlacedItem => {
    const it = itemFromProduct(catalog, t.p, run, offset, t.p.mount_height ?? 0, makeId(), { width: t.width });
    return withFixtureParts(t.depth ? { ...it, depth: t.depth, name: "Shower" } : it);
  };
  /** The valve and head go on an end wall that is a wall of the room, else on the back wall. */
  const plumb = (d: DesignData, it: PlacedItem): PlacedItem => {
    if (!it.shower) return it;
    const sides = showerSides(d, it);
    const side = sides.left === "room" && it.shower.seat !== "left" ? "left" : sides.right === "room" && it.shower.seat !== "right" ? "right" : "back";
    const niche = it.shower.niche ? { ...it.shower.niche, width: Math.min(it.shower.niche.width, it.width - 12), wall: side === "back" ? (sides.left === "room" ? "left" as const : sides.right === "room" ? "right" as const : "back" as const) : "back" as const } : null;
    return { ...it, shower: { ...it.shower, plumbing: side, niche: side === "back" && niche?.wall === "back" ? null : niche } };
  };

  if (alone) {
    const it = plumb(design, { ...make({ p: fx("shower-60x36"), width: spec.width, depth: spec.depth }, "A", 0), shower: showerFrom(spec, false) });
    design = { ...design, items: [{ ...it, height: Math.min(it.height, spec.ceiling) }] };
    return { design, notes: findProblems(design).map((p) => p.message + ".") };
  }

  // ---------- what goes in, biggest first ----------
  const lens = [spec.width, spec.depth];
  const alcove = lens.filter((l) => l >= 34 && l <= 72).sort((a, b) => b - a);
  const steps: Step[] = [];
  const shower: Step = {
    name: "the shower", shower: () => showerFrom(spec, false),
    tries: [
      ...alcove.flatMap((w) => [42, 36, 34].map((d) => ({ p: fx("shower-60x36"), width: w, depth: d }))),
      ...["60x36", "48x36", "42x36", "36x36"].map((s) => ({ p: fx(`shower-${s}`) })),
    ],
  };
  const free: Step = { name: "the freestanding tub", tries: [{ p: fx("tub-free-66") }, { p: fx("tub-free-60") }] };
  if (spec.bathing === "both") steps.push(free);
  if (spec.bathing === "shower" || spec.bathing === "both") steps.push(shower);
  if (spec.bathing === "freestanding") steps.push(free);
  if (spec.bathing === "tub_shower") steps.push({ name: "the tub", shower: () => showerFrom(spec, true), tries: [{ p: fx("tub-60x32") }, { p: fx("tub-60x30") }] });
  if (spec.toilet) steps.push({ name: "the toilet", tries: [{ p: fx("toilet") }, { p: fx("toilet-round") }] });
  const pedestal: Try = { p: fx("pedestal") };
  if (spec.sink !== "none") {
    const all = catalog.products.filter((p) => p.category === "vanity" && p.placeable && p.width && p.height && p.depth && (p.style === "sink_base" || p.style === "vanity_combo"));
    const mine = all.filter((p) => p.line_id === spec.lineId);
    const list = (mine.length ? mine : all).filter((p) => p.width! <= 48).sort((a, b) => b.width! - a.width!);
    const pick = [...new Map(list.map((p) => [p.width, p])).values()].slice(0, 6).map((p) => ({ p }));
    if (spec.sink !== "pedestal" && !pick.length) notes.push("There are no sink vanities in the catalog, so a pedestal sink was used.");
    const tries = spec.sink === "pedestal" || !pick.length ? [pedestal] : [...pick, pedestal];
    steps.push({ name: "the sink", tries });
    if (spec.sink === "double") steps.push({ name: "the second sink", tries: pick.length ? pick : [pedestal] });
  }

  // ---------- try them around the room ----------
  const walls = roomShape(room).walls;
  // the wall across from the door is the best place for the shower or tub
  const across: Record<string, string> = { A: "C", B: "D", C: "A", D: "B" };
  const far = spec.door ? across[spec.door.wall] : "A";
  let budget = 30000;
  let best: PlacedItem[] = [];
  const place = (i: number, items: PlacedItem[]): boolean => {
    if (i === steps.length) {
      best = items;
      return true;
    }
    const step = steps[i];
    for (const t of step.tries) {
      const w = t.width ?? t.p.width!;
      const order = [...walls].sort((a, b) => Number(b.id === far) - Number(a.id === far) || a.length - b.length);
      const beside = step.name === "the second sink" ? items[items.length - 1].run : "";
      for (const wall of i === 0 ? order : [...order].sort((a, b) => Number(b.id === beside) - Number(a.id === beside) || b.length - a.length)) {
        if (wall.length < w - 0.01 || (t.width && Math.abs(wall.length - t.width) > 0.01)) continue;
        const spots: number[] = [];
        // a second sink goes beside the first when it can
        const mate = step.name === "the second sink" ? items[items.length - 1] : null;
        if (mate?.run === wall.id) spots.push(mate.offset + mate.width, mate.offset - w);
        if (t.p.style === "bathtub" || t.p.style === "shower") spots.push(0, wall.length - w, (wall.length - w) / 2);
        else for (let s = 0; s <= wall.length - w + 0.01; s += 1.5) spots.push(s);
        for (const s of [...new Set(spots)]) {
          if (--budget < 0) return false;
          let it = make(t, wall.id, s);
          if (step.shower) it = plumb(design, { ...it, shower: step.shower(it) });
          const next = [...items, it];
          const trial = { ...design, items: next };
          if (findProblems(trial).length) continue;
          // 18" from the toilet's center to anything beside it is more comfortable; taken when the room allows
          if (it.style === "toilet" && budget > 15000 && toiletRoom(trial, it) < 18) continue;
          if (next.length > best.length) best = next;
          if (place(i + 1, next)) return true;
          if (budget < 0) return false;
        }
      }
    }
    return false;
  };
  const missing: string[] = [];
  while (steps.length && !place(0, [])) {
    // leave out the first thing that would not go in, and try the rest again
    missing.push(...steps.splice(Math.min(best.length, steps.length - 1), 1).map((x) => x.name));
    best = [];
    budget = 8000;
  }

  // a mirror over each sink
  const mirrors: PlacedItem[] = [];
  for (const it of best) {
    const c = sinkCenter(it);
    if (c === null) continue;
    const p = FIXTURES.filter((x) => x.style === "mirror" && x.width! <= Math.max(24, it.width)).sort((a, b) => b.width! - a.width!)[0];
    const m = make({ p }, it.run, Math.max(it.offset, Math.min(it.offset + it.width - p.width!, c - p.width! / 2)));
    if (!findProblems({ ...design, items: [...best, m] }).length) mirrors.push(m);
  }
  design = { ...design, items: [...best, ...mirrors] };
  if (missing.length) notes.unshift(`There was no room for ${missing.join(" and ")} with the clearances the code asks for. Try a smaller choice, or move the door.`);
  return { design, notes };
}
