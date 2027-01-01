// The mechanical, electrical and plumbing (MEP) plan (owner, 2026-11-21: "start
// the new drawings"). Symbols follow the K&B drawing standards: wall-mounted
// symbols have a tail to the wall, floor-mounted ones are boxed, ceiling ones
// stand alone; every symbol on the plan is in the legend, grouped mechanical,
// electrical, lighting, plumbing; switching lines are long dash-dot arcs.
//
// "Lay out outlets, lights and plumbing" proposes a full plan from the kitchen:
// countertop receptacles so no point along the counter is more than 24" from
// one, the appliance outlets and hook-ups, recessed lights over the counters
// and the floor, pendants over the island, under-cabinet lights, and the
// switches by the entry door. Everything can be moved, added or deleted after.

import { islandRect, nearestWall, solidWalls, roomShape, runFrame, pointOn, insideRoom, type Vec } from "./geometry";
import { BASE_TOP, COUNTER_STYLES } from "./plan";
import type { DesignData, PlacedItem } from "./types";
import { liveOpenings } from "./types";
import { hasShower, isBath, showerInside, showerOf, sinkCenters, tubFaucetAt } from "./bath";
import { isFreestandingTub } from "./fixtures";

export type MepGroup = "mechanical" | "electrical" | "lighting" | "plumbing";
export type Mount = "wall" | "ceiling" | "floor" | "cabinet";

export type MepKind =
  | "duplex" // 120V duplex receptacle
  | "duplex_switched" // 120V duplex, switched (garbage disposal)
  | "r240" // 208/240V receptacle
  | "hardwired" // 120V special hard-wired connection
  | "junction"
  | "data"
  | "switch"
  | "recessed"
  | "pendant"
  | "ceiling_light"
  | "sconce"
  | "undercabinet"
  | "disposal"
  | "supply_valve" // wall supply valve: ice maker, pot filler, sink stops
  | "gas_valve"
  | "exhaust" // hood exhaust duct, with its direction
  | "thermostat"
  | "register"
  | "smoke"
  | "vent_fan" // bathroom exhaust fan, ducted outdoors
  | "shower_valve"
  | "shower_head"
  | "drain" // toilet, sink, tub and shower drains
  | "tub_faucet" // a tub faucet rising from the floor
  | "ceiling_fan";

export interface MepKindInfo {
  name: string;
  group: MepGroup;
  mount: Mount;
  /** Goes in the lighting and switching schedule (lights and switches) or the MEP schedule. */
  schedule: "lighting" | "mep";
}

export const MEP_KINDS: Record<MepKind, MepKindInfo> = {
  exhaust: { name: "Exhaust duct", group: "mechanical", mount: "ceiling", schedule: "mep" },
  thermostat: { name: "Thermostat", group: "mechanical", mount: "wall", schedule: "mep" },
  vent_fan: { name: "Bathroom exhaust fan", group: "mechanical", mount: "ceiling", schedule: "mep" },
  ceiling_fan: { name: "Ceiling fan", group: "mechanical", mount: "ceiling", schedule: "mep" },
  register: { name: "Supply register", group: "mechanical", mount: "floor", schedule: "mep" },
  duplex: { name: "120V duplex receptacle", group: "electrical", mount: "wall", schedule: "mep" },
  duplex_switched: { name: "120V duplex receptacle, switched", group: "electrical", mount: "wall", schedule: "mep" },
  r240: { name: "208/240V receptacle", group: "electrical", mount: "wall", schedule: "mep" },
  hardwired: { name: "120V hard-wired connection", group: "electrical", mount: "wall", schedule: "mep" },
  junction: { name: "Junction box", group: "electrical", mount: "wall", schedule: "mep" },
  data: { name: "Data receptacle", group: "electrical", mount: "wall", schedule: "mep" },
  smoke: { name: "Smoke detector", group: "electrical", mount: "ceiling", schedule: "mep" },
  recessed: { name: "Recessed light", group: "lighting", mount: "ceiling", schedule: "lighting" },
  pendant: { name: "Pendant light", group: "lighting", mount: "ceiling", schedule: "lighting" },
  ceiling_light: { name: "Ceiling light", group: "lighting", mount: "ceiling", schedule: "lighting" },
  sconce: { name: "Wall sconce", group: "lighting", mount: "wall", schedule: "lighting" },
  undercabinet: { name: "Under-cabinet light", group: "lighting", mount: "wall", schedule: "lighting" },
  switch: { name: "Light switch", group: "lighting", mount: "wall", schedule: "lighting" },
  disposal: { name: "Garbage disposal", group: "plumbing", mount: "cabinet", schedule: "mep" },
  supply_valve: { name: "Water supply valve", group: "plumbing", mount: "wall", schedule: "mep" },
  shower_valve: { name: "Shower or tub valve", group: "plumbing", mount: "wall", schedule: "mep" },
  shower_head: { name: "Shower head", group: "plumbing", mount: "wall", schedule: "mep" },
  tub_faucet: { name: "Floor-mounted tub faucet", group: "plumbing", mount: "floor", schedule: "mep" },
  drain: { name: "Drain", group: "plumbing", mount: "floor", schedule: "mep" },
  gas_valve: { name: "Gas shut-off valve", group: "plumbing", mount: "wall", schedule: "mep" },
};

export const GROUP_ORDER: MepGroup[] = ["mechanical", "electrical", "lighting", "plumbing"];
export const GROUP_NAME: Record<MepGroup, string> = {
  mechanical: "Mechanical (HVAC)",
  electrical: "Electrical (power, data and communication)",
  lighting: "Lighting and switching",
  plumbing: "Plumbing and gas",
};

/** What the tags next to a symbol mean (the book's type designations). */
export const TAG_MEANING: Record<string, string> = {
  GFCI: "ground fault protected",
  DW: "dishwasher",
  GD: "garbage disposal",
  R: "refrigerator",
  MW: "microwave",
  RA: "range",
  HV: "hood vent",
  DM: "dimmer",
  "3": "3-way, two switches for the same lights",
  WP: "weatherproof cover",
  SK: "kitchen sink",
  WC: "toilet",
  LAV: "bathroom sink",
  SH: "shower",
  TUB: "tub",
  EF: "exhaust fan",
  R2: "rated for a wet location",
  V1: "over the mirror",
};

export interface MepItem {
  id: string;
  kind: MepKind;
  /** Type designation shown beside the symbol (GFCI, DW, R1...). */
  tag: string;
  /** Wall-mounted pieces sit on a wall at an offset from its left end; the rest stand at x, y. */
  wall: string | null;
  offset: number;
  x: number;
  y: number;
  /** Height above the finished floor to the center of the box, or a plain-words place ("in sink base"). */
  aff: string;
  /** Under-cabinet lights: the length along the wall. */
  length?: number;
  /** Switches: the lights they control (drawn as switching lines). */
  controls?: string[];
  /** Exhaust: which way the duct runs, in plain words. */
  note?: string;
  /** Already there and staying; everything else on the plan is new work. Printed as (E). */
  existing?: boolean;
  auto?: boolean;
}

export interface MepSpec {
  description?: string;
  manufacturer?: string;
  product?: string;
  finish?: string;
  kelvin?: string;
  notes?: string;
  suppliedBy?: string;
  installedBy?: string;
}

export interface MepData {
  items: MepItem[];
  rangeFuel: "gas" | "electric" | null;
  disposal: boolean;
  /** Schedule entries by key (kind and tag), filled in by the designer. */
  specs: Record<string, MepSpec>;
}

export const emptyMep = (): MepData => ({ items: [], rangeFuel: null, disposal: true, specs: {} });
export const mepOf = (d: DesignData): MepData => ({ ...emptyMep(), ...(d.mep ?? {}) });

/** Key for the legend and schedules: one row per kind and tag. */
export const mepKey = (m: Pick<MepItem, "kind" | "tag">) => `${m.kind}${m.tag ? `:${m.tag}` : ""}`;

/** Where a piece is on the plan, and for wall pieces, which way the wall faces (into the room). */
export function mepPoint(design: DesignData, m: MepItem): { p: Vec; n: Vec | null; u: Vec | null } {
  if (m.wall) {
    const f = runFrame(design, m.wall);
    if (f) return { p: pointOn(f, m.offset, 0), n: f.n, u: f.u };
  }
  return { p: { x: m.x, y: m.y }, n: null, u: null };
}

function spansOf(items: PlacedItem[]): [number, number][] {
  const s = items.map((i) => [i.offset, i.offset + i.width] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1] + 0.1) last[1] = Math.max(last[1], x[1]);
    else out.push([...x]);
  }
  return out;
}

/** Countertop receptacles along a counter: no point more than 24" from one, none over the sink. */
export function counterOutlets(a: number, b: number, avoid: [number, number][]): number[] {
  const len = b - a;
  if (len < 12) return [];
  const n = Math.max(1, Math.ceil((len - 48) / 48) + 1);
  const raw = n === 1 ? [a + len / 2] : Array.from({ length: n }, (_, i) => a + Math.min(24, len / 2) + (i * (len - 2 * Math.min(24, len / 2))) / (n - 1));
  return raw.map((x) => {
    const hit = avoid.find(([s0, s1]) => x > s0 - 3 && x < s1 + 3);
    if (!hit) return x;
    // slide off the sink to whichever side is closer and still on the counter
    const left = hit[0] - 6;
    const right = hit[1] + 6;
    const ok = (v: number) => v >= a + 3 && v <= b - 3;
    if (ok(left) && (Math.abs(left - x) <= Math.abs(right - x) || !ok(right))) return left;
    return ok(right) ? right : x;
  });
}

/** Proposes the whole MEP plan for the kitchen as drawn. Replaces what was proposed before; keeps pieces added by hand. */
export function layoutMep(design: DesignData, makeId: () => string): { mep: MepData; notes: string[] } {
  if (isBath(design)) return layoutBathMep(design, makeId);
  const prev = mepOf(design);
  const keep = prev.items.filter((m) => !m.auto);
  const items: MepItem[] = [];
  const notes: string[] = [];
  const shape = roomShape(design.room);
  const add = (m: Omit<MepItem, "id" | "auto" | "x" | "y" | "offset" | "wall"> & Partial<MepItem>) => {
    const it: MepItem = { id: makeId(), wall: null, offset: 0, x: 0, y: 0, auto: true, ...m } as MepItem;
    items.push(it);
    return it;
  };
  const onWall = (wall: string, offset: number, kind: MepKind, tag: string, aff: string, extra: Partial<MepItem> = {}) =>
    add({ kind, tag, aff, wall, offset, ...extra });

  for (const w of shape.walls) {
    if (w.open) continue;
    const here = design.items.filter((i) => i.run === w.id);
    // countertop receptacles, one counter at a time (a range or fridge splits a counter)
    const counters = spansOf(here.filter((i) => i.mountHeight === 0 && COUNTER_STYLES.has(i.style) && Math.abs(i.height - BASE_TOP) < 0.01));
    const sinks = here.filter((i) => i.style === "sink_base").map((i) => [i.offset, i.offset + i.width] as [number, number]);
    for (const [a, b] of counters) {
      for (const x of counterOutlets(a, b, sinks)) onWall(w.id, x, "duplex", "GFCI", "In the backsplash");
    }
    for (const it of here) {
      const c = it.offset + it.width / 2;
      if (it.style === "sink_base") {
        onWall(w.id, c + 4, "supply_valve", "SK", "In the sink base, hot and cold");
        const dr = pointOn(w, c - 5, 3);
        add({ kind: "drain", tag: "SK", aff: "In the wall, in the sink base", x: dr.x, y: dr.y });
        const dw = here.find((d) => d.style === "dishwasher" && Math.abs(d.offset - (it.offset + it.width)) < 1 || d.style === "dishwasher" && Math.abs(d.offset + d.width - it.offset) < 1);
        if (dw) onWall(w.id, c + (dw.offset > it.offset ? it.width / 4 : -it.width / 4), "duplex", "DW", "In the sink base");
        if (prev.disposal) {
          const gd = onWall(w.id, c - (dw && dw.offset > it.offset ? it.width / 4 : -it.width / 4), "duplex_switched", "GD", "In the sink base");
          const g = pointOn(w, c, it.depth / 2);
          add({ kind: "disposal", tag: "", aff: "Under the sink", x: g.x, y: g.y });
          // the disposal switch beside the sink, in the backsplash
          const sw = onWall(w.id, it.offset - 3 > 0 ? it.offset - 3 : it.offset + it.width + 3, "switch", "GD", "In the backsplash");
          sw.controls = [gd.id];
        }
      }
      if (it.style === "refrigerator") {
        onWall(w.id, c - 6, "duplex", "R", "Behind the refrigerator");
        onWall(w.id, c + 6, "supply_valve", "R", "Behind the refrigerator (ice maker)");
      }
      if (it.style === "range") {
        if (prev.rangeFuel === "gas") {
          onWall(w.id, c - 10, "duplex", "RA", "Behind the range, near the floor");
          onWall(w.id, c + 10, "gas_valve", "RA", "Behind the range, near the floor");
        } else if (prev.rangeFuel === "electric") onWall(w.id, c, "r240", "RA", "Behind the range, near the floor");
        else notes.push("Pick gas or electric for the range, then lay out again to place its hook-up.");
      }
      if (it.style === "hood") {
        onWall(w.id, c, "hardwired", "HV", "Inside the hood");
        // the exhaust arrow starts in front of the hood and points through the wall, clear of the hood's connection
        const p = pointOn(w, c, it.depth + 2);
        add({ kind: "exhaust", tag: "HV", aff: "", x: p.x, y: p.y, note: "Duct to the exterior, rigid metal" });
      }
      if (it.style === "wall_microwave") onWall(w.id, c, "duplex", "MW", "Inside the cabinet above");
    }
    // under-cabinet lights, one under each run of wall cabinets
    for (const [a, b] of spansOf(here.filter((i) => i.mountHeight > 0 && i.category === "wall" && i.style !== "hood"))) {
      if (b - a >= 12) onWall(w.id, a + 1, "undercabinet", "U1", "Under the wall cabinets", { length: b - a - 2 });
    }
  }

  // islands: a receptacle on the island when the local code asks for one, noted
  if (design.items.some((i) => design.islands.some((s) => s.id === i.run))) notes.push("Check the island receptacle the local code asks for, and add it on the island side or end.");

  // recessed lights: a row over the front of each counter, then the open floor
  const lights: Vec[] = [];
  for (const w of shape.walls) {
    if (w.open) continue;
    const base = design.items.filter((i) => i.run === w.id && i.mountHeight === 0);
    for (const [a, b] of spansOf(base)) {
      const len = b - a;
      if (len < 24) continue;
      const n = Math.max(1, Math.round(len / 48));
      for (let i = 0; i < n; i++) {
        const s = a + (len * (i + 0.5)) / n;
        lights.push(pointOn(w, s, 27));
      }
    }
  }
  const tooClose = (p: Vec, d: number) => lights.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < d);
  const islandRects = design.islands.filter((s) => design.items.some((i) => i.run === s.id)).map((s) => islandRect(design, s));
  const B = shape.bounds;
  const t = design.room.wallThickness ?? 4.5;
  for (let y = B.y0 + t + 60; y < B.y1 - t - 36; y += 60) {
    for (let x = B.x0 + t + 60; x < B.x1 - t - 36; x += 60) {
      const p = { x, y };
      if (!insideRoom(design.room, p) || tooClose(p, 40)) continue;
      if (islandRects.some((r) => x > r.x0 - 12 && x < r.x1 + 12 && y > r.y0 - 12 && y < r.y1 + 12)) continue;
      lights.push(p);
    }
  }
  const cans = lights.map((p) => add({ kind: "recessed", tag: "R1", aff: "Ceiling", x: p.x, y: p.y }));

  // pendants over each island
  const pendants: MepItem[] = [];
  for (const r of islandRects) {
    const long = r.x1 - r.x0 >= r.y1 - r.y0;
    const len = long ? r.x1 - r.x0 : r.y1 - r.y0;
    const n = Math.min(3, Math.max(1, Math.round(len / 36)));
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      const x = long ? r.x0 + len * k : (r.x0 + r.x1) / 2;
      const y = long ? (r.y0 + r.y1) / 2 : r.y0 + len * k;
      pendants.push(add({ kind: "pendant", tag: "P1", aff: "Ceiling, hung over the island", x, y }));
    }
  }
  const under = items.filter((m) => m.kind === "undercabinet");

  // switches: a gang by the entry door, on the latch side
  const door = liveOpenings(design).find((o) => o.type === "door");
  let at: { wall: string; s: number; step: number } | null = null;
  if (door) {
    const f = runFrame(design, door.wall);
    const latchRight = door.hinge === "left";
    const s = latchRight ? door.offset + door.width + 2.5 + 3 : door.offset - 2.5 - 3;
    if (f) at = { wall: door.wall, s: Math.max(2, Math.min(f.length - 2, s)), step: latchRight ? 4.5 : -4.5 };
  } else {
    const w = shape.walls.find((x) => !x.open && !design.items.some((i) => i.run === x.id)) ?? shape.walls.find((x) => !x.open);
    if (w) at = { wall: w.id, s: 6, step: 4.5 };
    notes.push("There is no door on the plan, so the switches were put at the end of a wall. Move them where they belong.");
  }
  if (at) {
    let k = 0;
    for (const [group, tag] of [[cans, "DM"], [pendants, "DM"], [under, ""]] as const) {
      if (!group.length) continue;
      const sw = onWall(at.wall, at.s + at.step * k++, "switch", tag, `48" AFF`);
      sw.controls = group.map((g) => g.id);
    }
    if (cans.length) addSecondDoorSwitch(design, items.find((m) => m.kind === "switch" && m.controls?.includes(cans[0].id)), add, notes);
  }

  notes.unshift(`Laid out ${items.filter((m) => MEP_KINDS[m.kind].group === "electrical").length} outlets and connections, ${cans.length + pendants.length + under.length} lights and ${items.filter((m) => m.kind === "switch").length} switches.`);
  return { mep: { ...prev, items: [...keep, ...items] }, notes };
}

/** Keeps the outlets and wall lights off the switches and off each other, so every symbol on the plan can be read. */
function spreadOnWalls(design: DesignData, items: MepItem[]) {
  const power = items.filter((m) => m.wall && MEP_KINDS[m.kind].group !== "plumbing");
  const placed = power.filter((m) => m.kind === "switch");
  const doors = liveOpenings(design);
  for (const m of power.filter((x) => x.kind !== "switch").sort((a, b) => Number(b.kind === "sconce") - Number(a.kind === "sconce"))) {
    const len = runFrame(design, m.wall!)?.length ?? 0;
    const ok = (s: number) => s >= 3 && s <= len - 3 && !doors.some((o) => o.wall === m.wall && s > o.offset - 2 && s < o.offset + o.width + 2)
      && placed.every((o) => o.wall !== m.wall || Math.abs(o.offset - s) >= 7);
    for (let d = 0; d <= 24; d += 1) {
      const s = [m.offset + d, m.offset - d].find(ok);
      if (s !== undefined) {
        m.offset = s;
        break;
      }
    }
    placed.push(m);
  }
}

/** With two doors, the main lights work from both: 3-way switches, one beside each door. */
function addSecondDoorSwitch(design: DesignData, first: MepItem | undefined, add: (m: Partial<MepItem> & Pick<MepItem, "kind" | "tag" | "aff">) => MepItem, notes: string[]) {
  const spot = first && switchSpot(design, 1);
  if (!first || !spot) return;
  first.tag = "3";
  add({ kind: "switch", tag: "3", aff: first.aff, wall: spot.wall, offset: spot.s }).controls = [...(first.controls ?? [])];
  notes.push("The room has two doors, so the main lights got 3-way switches, one beside each door.");
}

/** Where the light switches go: beside the entry door, on the latch side. */
function switchSpot(design: DesignData, nth = 0): { wall: string; s: number; step: number; found: boolean } | null {
  const door = liveOpenings(design).filter((o) => o.type === "door")[nth];
  if (!door && nth) return null;
  const f = door && runFrame(design, door.wall);
  if (door && f) {
    const right = door.offset + door.width + 5.5;
    const left = door.offset - 5.5;
    // the latch side when there is wall there, else the hinge side
    const useRight = door.hinge === "left" ? right < f.length - 1 : left < 1;
    return { wall: door.wall, s: Math.max(2, Math.min(f.length - 2, useRight ? right : left)), step: useRight ? 7 : -7, found: true };
  }
  const w = roomShape(design.room).walls.find((x) => !x.open);
  return w ? { wall: w.id, s: 6, step: 7, found: false } : null;
}

/**
 * The plan for a bathroom or a shower: a GFCI outlet within 36" of each sink (CEC 210.52(D)), the
 * water and drains, the shower's valve and head, a light over each mirror or sink, a wet-rated light
 * in the shower, a ceiling light, the exhaust fan and the switches.
 */
function layoutBathMep(design: DesignData, makeId: () => string): { mep: MepData; notes: string[] } {
  const prev = mepOf(design);
  const items: MepItem[] = [];
  const notes: string[] = [];
  const add = (m: Partial<MepItem> & Pick<MepItem, "kind" | "tag" | "aff">) => {
    const it: MepItem = { id: makeId(), wall: null, offset: 0, x: 0, y: 0, auto: true, ...m };
    items.push(it);
    return it;
  };
  const shape = roomShape(design.room);
  const vanityLights: MepItem[] = [];
  const cans: MepItem[] = [];
  for (const it of design.items) {
    const f = runFrame(design, it.run);
    if (!f) continue;
    const wall = f.kind === "wall" ? f.id : null;
    const c = it.offset + it.width / 2;
    const at = (s: number, t: number) => pointOn(f, s, t);
    const bowls = wall ? sinkCenters(it) : [];
    if (bowls.length) {
      // beside the bowl, over the counter: on the vanity's roomier side, or between two sinks
      const sink = bowls[0];
      const right = it.offset + it.width - sink >= sink - it.offset;
      const s = bowls.length > 1 ? (sink + bowls[1]) / 2 : right ? Math.min(f.length - 3, sink + 14) : Math.max(3, sink - 14);
      add({ kind: "duplex", tag: "GFCI", aff: "Over the counter, within 36\" of the sink", wall, offset: s });
    }
    for (const sink of bowls) {
      add({ kind: "supply_valve", tag: "LAV", aff: "Under the sink, hot and cold", wall, offset: sink });
      const dr = at(sink, it.depth * 0.55);
      add({ kind: "drain", tag: "LAV", aff: "Trap under the sink", x: dr.x, y: dr.y });
      vanityLights.push(add({ kind: "sconce", tag: "V1", aff: `${Math.min(80, design.room.ceiling - 10)}" AFF, over the mirror`, wall, offset: sink }));
    }
    if (it.style === "toilet") {
      if (wall) add({ kind: "supply_valve", tag: "WC", aff: "Beside the toilet, near the floor", wall, offset: Math.max(1, c - 8) });
      const p = at(c, 12);
      add({ kind: "drain", tag: "WC", aff: "Floor flange; set the rough-in from the toilet's spec sheet", x: p.x, y: p.y });
    }
    if (it.style === "bathtub") {
      const p = at(isFreestandingTub(it) ? c : it.shower?.plumbing === "right" ? it.offset + it.width - 8 : it.offset + 8, it.depth / 2);
      add({ kind: "drain", tag: "TUB", aff: "Tub drain and overflow", x: p.x, y: p.y });
      const fc = tubFaucetAt(it);
      if (fc) {
        const q = at(fc.s, fc.t);
        if (fc.mount === "wall" && wall) add({ kind: "shower_valve", tag: "TUB", aff: "Wall-mounted tub faucet, per its spec sheet", wall, offset: fc.s });
        else add({ kind: "tub_faucet", tag: "TUB", aff: fc.mount === "floor" ? "Hot and cold up through the floor; rough-in per its spec sheet" : "On the tub deck, hot and cold below", x: q.x, y: q.y });
      }
    }
    if (hasShower(it)) {
      const sp = showerOf(it);
      const r = showerInside(design, it);
      const mid = at(it.offset + (r.s0 + r.s1) / 2, it.depth / 2);
      if (it.style === "shower") {
        const p = sp.drain === "linear" ? at(it.offset + (r.s0 + r.s1) / 2, 3) : mid;
        add({ kind: "drain", tag: "SH", aff: sp.drain === "linear" ? "Linear drain" : "Shower drain", x: p.x, y: p.y });
      }
      // the valve and head stand on the plumbing wall: this wall, or the room wall at that end
      const i = shape.walls.findIndex((w) => w.id === it.run);
      let on: { wall: string; s: number } | null = null;
      if (i >= 0) {
        const n = shape.walls.length;
        if (sp.plumbing === "back") on = { wall: shape.walls[i].id, s: c };
        else if (sp.plumbing === "left" && it.offset < 1 && !shape.walls[(i + n - 1) % n].open) on = { wall: shape.walls[(i + n - 1) % n].id, s: shape.walls[(i + n - 1) % n].length - it.depth / 2 };
        else if (sp.plumbing === "right" && it.offset + it.width > shape.walls[i].length - 1 && !shape.walls[(i + 1) % n].open) on = { wall: shape.walls[(i + 1) % n].id, s: it.depth / 2 };
      }
      if (!on) {
        // the plumbing wall can also be an inner wall
        const end = sp.plumbing === "back" ? at(c, 0) : at(sp.plumbing === "left" ? it.offset : it.offset + it.width, it.depth / 2);
        const w = nearestWall(design, end, 1.5);
        if (w && (sp.plumbing !== "back" || w.frame.id === it.run)) on = { wall: w.frame.id, s: w.s };
      }
      if (on) {
        add({ kind: "shower_valve", tag: "SH", aff: `${sp.valveHeight}" AFF`, wall: on.wall, offset: on.s - 9 });
        add({ kind: "shower_head", tag: "SH", aff: `${sp.headHeight}" AFF${sp.handShower ? ", with a hand shower" : ""}`, wall: on.wall, offset: on.s + 9 });
      } else notes.push("The shower's plumbing wall is not a wall of the room, so its valve and head are on the shower drawings only.");
      const l = at(it.offset + (r.s0 + r.s1) / 2, it.depth * (it.style === "shower" ? 0.3 : 0.5));
      cans.push(add({ kind: "recessed", tag: "R2", aff: "Ceiling, over the shower", x: l.x, y: l.y }));
    }
  }

  // the open floor: a light in the middle of it, and the fan beside
  const B = shape.bounds;
  const T = design.room.wallThickness;
  const quads = design.items.filter((i) => i.style === "shower" || i.style === "bathtub").map((i) => ({ i, f: runFrame(design, i.run)! }));
  const over = (p: Vec) => quads.some(({ i, f }) => {
    const s = (p.x - f.origin.x) * f.u.x + (p.y - f.origin.y) * f.u.y;
    const t = (p.x - f.origin.x) * f.n.x + (p.y - f.origin.y) * f.n.y;
    return s > i.offset - 4 && s < i.offset + i.width + 4 && t > -4 && t < i.depth + 4;
  });
  const open: Vec[] = [];
  for (let x = B.x0 + T + 9; x < B.x1 - T - 8; x += 3) for (let y = B.y0 + T + 9; y < B.y1 - T - 8; y += 3) if (insideRoom(design.room, { x, y }) && !over({ x, y })) open.push({ x, y });
  let fan: MepItem | null = null;
  let ceiling: MepItem | null = null;
  if (open.length) {
    const m = { x: open.reduce((n, p) => n + p.x, 0) / open.length, y: open.reduce((n, p) => n + p.y, 0) / open.length };
    const near = (q: Vec, not?: Vec) => open.filter((p) => !not || Math.hypot(p.x - not.x, p.y - not.y) >= 18).sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0];
    const p = near(m);
    ceiling = add({ kind: "recessed", tag: "R1", aff: "Ceiling", x: p.x, y: p.y });
    const wet = quads[0] ? pointOn(quads[0].f, quads[0].i.offset + quads[0].i.width / 2, quads[0].i.depth / 2) : m;
    const q = near(wet, p) ?? p;
    fan = add({ kind: "vent_fan", tag: "EF", aff: "Ceiling, ducted outdoors", x: q.x, y: q.y });
  }
  const spot = switchSpot(design);
  if (spot) {
    if (!spot.found) notes.push("There is no door on the plan, so the switches were put at the end of a wall. Move them where they belong.");
    let k = 0;
    const groups: [MepItem[], string][] = [[[...(ceiling ? [ceiling] : []), ...cans], ""], [vanityLights, "DM"], [fan ? [fan] : [], "EF"]];
    for (const [group, tag] of groups) {
      if (!group.length) continue;
      const sw = add({ kind: "switch", tag, aff: `48" AFF`, wall: spot.wall, offset: spot.s + spot.step * k++ });
      sw.controls = group.map((g) => g.id);
    }
    addSecondDoorSwitch(design, items.find((m) => m.kind === "switch" && m.tag === "" && m.controls?.length), add, notes);
  }
  spreadOnWalls(design, items);
  const count = (g: MepGroup) => items.filter((m) => MEP_KINDS[m.kind].group === g && m.kind !== "switch").length;
  notes.unshift(`Laid out ${count("electrical")} outlet${count("electrical") === 1 ? "" : "s"}, ${count("lighting")} lights, the fan, and the water and drains.`);
  return { mep: { ...prev, items: [...prev.items.filter((m) => !m.auto), ...items] }, notes };
}

/** A piece added by hand from the palette: on the chosen wall, or in the middle of the room. */
export function newMepItem(design: DesignData, kind: MepKind, wall: string | null, makeId: () => string): MepItem {
  const info = MEP_KINDS[kind];
  const shape = roomShape(design.room);
  const B = shape.bounds;
  const center = { x: (B.x0 + B.x1) / 2, y: (B.y0 + B.y1) / 2 };
  const solid = solidWalls(design);
  const w = solid.find((x) => x.id === wall) ?? solid[0];
  const tag = kind === "duplex" ? "" : kind === "recessed" ? "R1" : kind === "pendant" ? "P1" : kind === "ceiling_light" ? "C1" : kind === "sconce" ? "S1" : kind === "undercabinet" ? "U1" : "";
  const aff = kind === "switch" || kind === "thermostat" ? `48" AFF` : info.mount === "ceiling" ? "Ceiling" : info.mount === "floor" ? "Floor" : "";
  if (info.mount === "wall" && w) {
    const taken = mepOf(design).items.filter((m) => m.wall === w.id).map((m) => m.offset);
    let s = w.length / 2;
    while (taken.some((o) => Math.abs(o - s) < 6) && s < w.length - 6) s += 8;
    return { id: makeId(), kind, tag, wall: w.id, offset: s, x: 0, y: 0, aff, length: kind === "undercabinet" ? 30 : undefined };
  }
  return { id: makeId(), kind, tag, wall: null, offset: 0, x: center.x, y: center.y, aff };
}

/** The other half of a 3-way pair: a second switch for the same lights, on another wall when there is one. Both are marked 3-way. */
export function addThreeWay(design: DesignData, sw: MepItem, makeId: () => string): { mep: MepData; id: string } {
  const mep = mepOf(design);
  const walls = solidWalls(design);
  const door = liveOpenings(design).find((o) => o.type === "door" && o.wall !== sw.wall);
  const wall = walls.find((w) => w.id === door?.wall) ?? walls.find((w) => w.id !== sw.wall) ?? walls[0];
  const id = makeId();
  const made: MepItem = { ...newMepItem(design, "switch", wall?.id ?? sw.wall, () => id), tag: "3", aff: sw.aff, controls: [...(sw.controls ?? [])] };
  if (door) made.offset = Math.max(2, Math.min(wall.length - 2, door.hinge === "left" ? door.offset + door.width + 5.5 : door.offset - 5.5));
  return { id, mep: { ...mep, items: [...mep.items.map((m) => (m.id === sw.id ? { ...m, tag: "3" } : m)), made] } };
}

/** Moves a piece: wall pieces slide along (and can change to) the nearest wall; the rest move freely. */
export function moveMep(design: DesignData, m: MepItem, to: Vec): MepItem {
  if (MEP_KINDS[m.kind].mount !== "wall") return { ...m, x: to.x, y: to.y };
  const w = nearestWall(design, to);
  return w ? { ...m, wall: w.frame.id, offset: Math.round(Math.max(1, Math.min(w.frame.length - 1, w.s)) * 2) / 2 } : m;
}
