// Bathroom and shower rules, kept in one place and free of drawing:
// which sides of a shower are walls, its inside size, the tile areas, and what
// would not pass inspection.
//
// The code minimums are the ones on the County of Orange "Residential Bathroom
// Remodel Requirements" sheet (2025 California codes, revised 01/2026):
//   CPC 402.5  toilet center 15" from a side wall or fixture, 30" to another toilet;
//              24" clear in front of a toilet or sink
//   CPC 408.7  shower inside at least 1,024 sq in, and holding a 30" circle
//   CPC 408.6  shower door opening at least 22"
//   CEC 210.52(D) a GFCI outlet within 36" of each sink

import { vanitySpec } from "./ready-vanities";
import { allFrames, insideRoom, itemQuad, onOpenFloor, partitionQuad, pointOn, quadsOverlap, roomShape, runFrame, runQuad, sinkHost, type Problem, type RunFrame, type Vec } from "./geometry";
import type { DesignData, PlacedItem, RoomType, ShowerSpec, TubFaucet } from "./types";
import { liveOpenings } from "./types";
import { fmtIn } from "./units";
import { defaultShower, defaultTubFaucet, isFreestandingTub } from "./fixtures";

export const TOILET_SIDE = 15;
export const FRONT_CLEAR = 24;
export const SHOWER_MIN_AREA = 1024;
export const SHOWER_MIN_CIRCLE = 30;
export const SHOWER_MIN_DOOR = 22;
/** How the shower is drawn; the installer's own sizes govern. */
export const CURB_W = 4;
export const CURB_H = 4;
export const SEAT_DEPTH = 15;
export const SEAT_HEIGHT = 18;
export const BUILT_WALL = 4.5;

export type ShowerWall = "back" | "left" | "right";
export type SideKind = "room" | "glass" | "wall";

export const roomTypeOf = (d: Pick<DesignData, "roomType">): RoomType => d.roomType ?? "kitchen";
export const isBath = (d: Pick<DesignData, "roomType">) => roomTypeOf(d) !== "kitchen";

/** A shower stall, or a tub with a shower over it. */
export const hasShower = (it: PlacedItem) => it.style === "shower" || (it.style === "bathtub" && !!it.shower);
export const showerOf = (it: PlacedItem): ShowerSpec => it.shower ?? defaultShower();
export const showersIn = (d: DesignData) => d.items.filter(hasShower);

/** The middle of the sink in a sink cabinet or a sink vanity, from the left end of its wall; null for anything else. */
export function sinkCenter(it: PlacedItem): number | null {
  if (it.style === "sink_base" || it.style === "pedestal_sink" || it.style === "sink") return it.offset + it.width / 2;
  if (it.style !== "vanity_combo") return null;
  if ((it.drawers || 3) >= 4) return it.offset + it.width / 2;
  // one bank of drawers: the sink is over the doors
  const bank = Math.min(15, it.width * 0.4);
  return it.offset + (it.hinge === "left" ? bank + (it.width - bank) / 2 : (it.width - bank) / 2);
}

/** Every sink in a piece: a finished vanity can have two. */
export function sinkCenters(it: PlacedItem): number[] {
  if (it.style === "ready_vanity") return vanitySpec(it.productId).sinks.map((s) => it.offset + s * it.width);
  const c = sinkCenter(it);
  return c === null ? [] : [c];
}

type FaucetSpot = { mount: TubFaucet["mount"]; s: number; t: number };

/** Where a tub's faucet stands, along the wall and out from it; null for anything else, and for a tub with a shower. */
export function tubFaucetAt(it: PlacedItem): FaucetSpot | null {
  if (it.style !== "bathtub" || it.shower) return null;
  const { mount, side, at } = it.tubFaucet ?? defaultTubFaucet(it);
  const c = it.offset + it.width / 2;
  if (at) return faucetSpot(it, mount, c + at.s, it.depth / 2 + at.t);
  if (mount === "wall") return { mount, s: c, t: 0 };
  const g = mount === "floor" ? 4 : -2;
  if (side === "left") return { mount, s: it.offset - g, t: it.depth / 2 };
  if (side === "right") return { mount, s: it.offset + it.width + g, t: it.depth / 2 };
  return { mount, s: c, t: side === "back" ? -g : it.depth + g };
}

/** The closest place to (s, t) a faucet of this kind can stand: anywhere on the floor clear of the tub, along the wall, or around the rim. */
function faucetSpot(it: PlacedItem, mount: TubFaucet["mount"], s: number, t: number): FaucetSpot {
  const s1 = it.offset + it.width;
  if (mount === "wall") return { mount, s: Math.max(it.offset + 2, Math.min(s1 - 2, s)), t: 0 };
  const g = mount === "floor" ? 2.5 : -2;
  const [x0, x1, y0, y1] = [it.offset - g, s1 + g, -g, it.depth + g];
  if (mount === "deck") { s = Math.max(x0, Math.min(x1, s)); t = Math.max(y0, Math.min(y1, t)); }
  else if (s <= x0 || s >= x1 || t <= y0 || t >= y1) return { mount, s, t };
  const near = Math.min(s - x0, x1 - s, t - y0, y1 - t);
  if (near === s - x0) return { mount, s: x0, t };
  if (near === x1 - s) return { mount, s: x1, t };
  return { mount, s, t: near === t - y0 ? y0 : y1 };
}

/** Where the faucet's spout ends: over the tub, by the shortest way in. */
export function tubSpoutEnd(it: PlacedItem, f: FaucetSpot): { s: number; t: number } {
  const inset = f.mount === "floor" ? 4 : 8;
  const into = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  return { s: into(f.s, it.offset + inset, it.offset + it.width - inset), t: into(f.t, inset, it.depth - inset) };
}

/** What stands at each end of a shower: a wall of the room, glass, or a wall built for it. */
export function showerSides(design: DesignData, it: PlacedItem): { left: SideKind; right: SideKind } {
  const walls = roomShape(design.room).walls;
  const i = walls.findIndex((w) => w.id === it.run);
  const sp = showerOf(it);
  const f = runFrame(design, it.run);
  // an inner wall at that end, or (away from the room's own walls) the edge of the room
  const against = (s: number) => {
    if (!f) return false;
    const p = pointOn(f, s, it.depth / 2);
    const q = [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]].map(([x, y]) => ({ x: p.x + x, y: p.y + y }));
    return (i < 0 && !insideRoom(design.room, p)) || (design.partitions ?? []).some((w) => `${w.id}:a` !== it.run && `${w.id}:b` !== it.run && quadsOverlap(q, partitionQuad(design, w)));
  };
  const l = against(it.offset - 1);
  const r = against(it.offset + it.width + 1);
  if (i < 0) return { left: l ? "room" : sp.left, right: r ? "room" : sp.right };
  const prev = walls[(i + walls.length - 1) % walls.length];
  const next = walls[(i + 1) % walls.length];
  return {
    left: l || (it.offset < 1 && !prev.open) ? "room" : sp.left,
    right: r || (it.offset + it.width > walls[i].length - 1 && !next.open) ? "room" : sp.right,
  };
}

/** The finished inside of a shower along the wall and out from it, measured to the middle of the curb. */
export function showerInside(design: DesignData, it: PlacedItem): { s0: number; s1: number; t0: number; t1: number } {
  const sides = showerSides(design, it);
  const sp = showerOf(it);
  return {
    s0: sides.left === "wall" ? BUILT_WALL : 0,
    s1: it.width - (sides.right === "wall" ? BUILT_WALL : 0),
    t0: 0,
    t1: it.depth - (sp.curb && it.style === "shower" ? CURB_W / 2 : 0),
  };
}

/** The bench's outline in the shower, or null. */
export function seatRect(design: DesignData, it: PlacedItem): { s0: number; s1: number; t0: number; t1: number } | null {
  const sp = showerOf(it);
  if (it.style !== "shower" || sp.seat === "none") return null;
  const r = showerInside(design, it);
  const front = it.depth - (sp.curb ? CURB_W : 0);
  if (sp.seat === "back") return { s0: r.s0, s1: r.s1, t0: 0, t1: SEAT_DEPTH };
  return sp.seat === "left" ? { s0: r.s0, s1: r.s0 + SEAT_DEPTH, t0: 0, t1: front } : { s0: r.s1 - SEAT_DEPTH, s1: r.s1, t0: 0, t1: front };
}

/** The front of a shower: where the glass is fixed and where you walk in, from its left end. */
export function showerFront(design: DesignData, it: PlacedItem): { s0: number; s1: number; entry: [number, number]; fixed: [number, number] | null; clear: number } {
  const { s0, s1 } = showerInside(design, it);
  const sp = showerOf(it);
  const len = s1 - s0;
  if (sp.entry === "curtain") return { s0, s1, entry: [s0, s1], fixed: null, clear: len };
  if (sp.entry === "sliding") return { s0, s1, entry: [s0, s1], fixed: null, clear: len / 2 - 1.5 };
  const w = Math.min(sp.doorWidth, len);
  const left = it.hinge === "left";
  const rest = len - w > 1;
  return {
    s0, s1, clear: w,
    entry: left ? [s0, s0 + w] : [s1 - w, s1],
    fixed: rest ? (left ? [s0 + w, s1] : [s0, s1 - w]) : null,
  };
}

/** The tiled walls of a shower or tub surround, with the height the tile starts and stops. */
export function tiledWalls(design: DesignData, it: PlacedItem): { wall: ShowerWall; length: number; z0: number; z1: number }[] {
  if (!hasShower(it)) return [];
  const sides = showerSides(design, it);
  const sp = showerOf(it);
  const z0 = it.style === "bathtub" ? it.height : 0;
  const z1 = Math.min(design.room.ceiling, sp.tileTop ?? design.room.ceiling);
  const out: { wall: ShowerWall; length: number; z0: number; z1: number }[] = [{ wall: "back", length: it.width, z0, z1 }];
  if (sides.left !== "glass") out.unshift({ wall: "left", length: it.depth, z0, z1 });
  if (sides.right !== "glass") out.push({ wall: "right", length: it.depth, z0, z1 });
  return out;
}

export const showerWallArea = (d: DesignData) => showersIn(d).flatMap((it) => tiledWalls(d, it)).reduce((n, w) => n + (w.length * Math.max(0, w.z1 - w.z0)) / 144, 0);
export const showerFloorArea = (d: DesignData) => d.items.filter((i) => i.style === "shower").reduce((n, it) => {
  const r = showerInside(d, it);
  return n + ((r.s1 - r.s0) * (r.t1 - r.t0)) / 144;
}, 0);

const ENTRY: Record<ShowerSpec["entry"], string> = { door: "hinged glass door", sliding: "sliding glass doors", open: "open entry, fixed glass", curtain: "curtain" };

/** The shower in one line, for the schedule. */
export function showerSummary(design: DesignData, it: PlacedItem): string {
  const fc = tubFaucetAt(it);
  if (fc) return fc.mount === "floor" ? "Floor-mounted faucet" : fc.mount === "wall" ? "Wall-mounted faucet" : "Faucet on the tub deck";
  if (!hasShower(it)) return "";
  const sp = showerOf(it);
  const f = showerFront(design, it);
  const out = [ENTRY[sp.entry] + (sp.entry === "door" || sp.entry === "open" ? `, ${fmtIn(f.clear)} opening` : "")];
  if (it.style === "shower") out.push(sp.curb ? "curb" : "curbless", sp.drain === "linear" ? "linear drain" : "center drain");
  if (sp.seat !== "none" && it.style === "shower") out.push(`bench on the ${sp.seat} wall`);
  if (sp.niche) out.push(`niche ${fmtIn(sp.niche.width)} x ${fmtIn(sp.niche.height)}`);
  if (sp.handShower) out.push("hand shower");
  const s = out.join(", ");
  return s[0].toUpperCase() + s.slice(1);
}

/** The least room beside a toilet's center: to a wall or to another fixture, up to 24". */
export function toiletRoom(design: DesignData, it: PlacedItem): number {
  const f = allFrames(design).find((x) => x.id === it.run);
  if (!f) return 24;
  const c = it.offset + it.width / 2;
  const others = design.items.filter((o) => o.id !== it.id && o.mountHeight < 12).map((o) => ({ o, g: allFrames(design).find((x) => x.id === o.run) })).filter((x) => x.g).map(({ o, g }) => itemQuad(o, g!));
  for (let r = TOILET_SIDE; r < 24; r += 1) {
    const q = runQuad(f, c - r - 1 + 0.05, c + r + 1 - 0.05, 0.1, it.depth);
    if (!onOpenFloor(design, q) || others.some((o) => quadsOverlap(q, o))) return r;
  }
  return 24;
}

const LABEL: Partial<Record<PlacedItem["style"], string>> = { toilet: "toilet", bathtub: "tub", shower: "shower", pedestal_sink: "sink", sink: "sink", ready_vanity: "vanity" };
const nameOf = (it: PlacedItem) => LABEL[it.style] ?? it.code;

/** A quarter circle, as points: a door swinging open. */
function swing(hinge: Vec, closed: Vec, open: Vec): Vec[] {
  const a = { x: closed.x - hinge.x, y: closed.y - hinge.y };
  const b = { x: open.x - hinge.x, y: open.y - hinge.y };
  return [hinge, ...Array.from({ length: 7 }, (_, i) => {
    const k = (i / 6) * (Math.PI / 2);
    return { x: hinge.x + a.x * Math.cos(k) + b.x * Math.sin(k), y: hinge.y + a.y * Math.cos(k) + b.y * Math.sin(k) };
  })];
}

/** What would not pass inspection, or would not work, in a bathroom. Nothing for a room with no bath fixtures. */
export function bathProblems(design: DesignData): Problem[] {
  const out: Problem[] = [];
  const bath = isBath(design);
  const frames = new Map<string, RunFrame>(allFrames(design).map((f) => [f.id, f]));
  const floor = design.items.filter((i) => (i.mountHeight < 12 || i.style === "ready_vanity" || (i.style === "sink" && !sinkHost(design, i))) && frames.has(i.run) && i.style !== "mirror");
  const quad = new Map(floor.map((i) => [i.id, itemQuad(i, frames.get(i.run)!)]));
  const inRoom = (q: Vec[]) => onOpenFloor(design, q);
  const hits = (q: Vec[], skip: string) => floor.find((o) => o.id !== skip && quadsOverlap(q, quad.get(o.id)!));

  for (const it of floor) {
    const f = frames.get(it.run)!;
    const c = it.offset + it.width / 2;
    if (it.style === "toilet") {
      const zone = runQuad(f, c - TOILET_SIDE + 0.1, c + TOILET_SIDE - 0.1, 0.1, it.depth);
      const side = hits(zone, it.id);
      if (side) out.push({ ids: [it.id, side.id], message: `The toilet needs ${TOILET_SIDE}" from its center to the ${nameOf(side)}` });
      else if (!inRoom(zone)) out.push({ ids: [it.id], message: `The toilet needs ${TOILET_SIDE}" from its center to the side wall` });
      for (const o of floor) {
        if (o.style === "toilet" && o.id > it.id && o.run === it.run && Math.abs(o.offset + o.width / 2 - c) < 30 - 0.01) out.push({ ids: [it.id, o.id], message: `Toilets need 30" center to center` });
      }
    }
    for (const mid of it.style === "toilet" ? [c] : bath ? sinkCenters(it) : []) {
      const half = Math.min(it.width / 2, it.style === "toilet" ? 9 : 12) - 0.1;
      const front = runQuad(f, mid - half, mid + half, it.depth + 0.1, it.depth + FRONT_CLEAR - 0.1);
      const what = it.style === "toilet" ? "toilet" : "sink";
      const hit = hits(front, it.id);
      if (hit) out.push({ ids: [it.id, hit.id], message: `The ${what} needs ${FRONT_CLEAR}" clear in front; the ${nameOf(hit)} is in the way` });
      else if (!inRoom(front)) out.push({ ids: [it.id], message: `The ${what} needs ${FRONT_CLEAR}" clear in front` });
      if (hit || !inRoom(front)) break; // said once for a vanity with two sinks
    }
    const fc = tubFaucetAt(it);
    if (fc?.mount === "floor") {
      const spot = runQuad(f, fc.s - 1.5, fc.s + 1.5, fc.t - 1.5, fc.t + 1.5);
      const hit = hits(spot, it.id);
      if (!inRoom(spot)) out.push({ ids: [it.id], message: "The tub's floor faucet lands in a wall. Drag it clear, or move the tub off the wall" });
      else if (hit) out.push({ ids: [it.id, hit.id], message: `The tub's floor faucet lands on the ${nameOf(hit)}` });
    }
    if (it.style === "shower") {
      const r = showerInside(design, it);
      const seat = seatRect(design, it);
      let w = r.s1 - r.s0;
      let d = r.t1 - r.t0;
      if (seat && showerOf(it).seat === "back") d -= SEAT_DEPTH;
      else if (seat) w -= SEAT_DEPTH;
      const withSeat = seat ? " beside the bench" : "";
      if (Math.min(w, d) < SHOWER_MIN_CIRCLE - 0.01) out.push({ ids: [it.id], message: `The shower needs a ${SHOWER_MIN_CIRCLE}" circle clear inside${withSeat}; it has ${fmtIn(Math.max(0, Math.min(w, d)))}` });
      else if (w * d < SHOWER_MIN_AREA - 0.5) out.push({ ids: [it.id], message: `The shower needs ${SHOWER_MIN_AREA.toLocaleString("en-US")} sq in inside${withSeat}; it has ${Math.floor(w * d).toLocaleString("en-US")}` });
      const front = showerFront(design, it);
      const sp = showerOf(it);
      if (sp.entry !== "curtain" && front.clear < SHOWER_MIN_DOOR - 0.01) out.push({ ids: [it.id], message: `The shower door needs a ${SHOWER_MIN_DOOR}" clear opening; it has ${fmtIn(front.clear)}` });
      if (sp.entry === "door") {
        const left = it.hinge === "left";
        const h = it.offset + front.entry[left ? 0 : 1];
        const o = it.offset + front.entry[left ? 1 : 0];
        const hit = hits(swing(pointOn(f, h, it.depth + 0.1), pointOn(f, o, it.depth + 0.1), pointOn(f, h, it.depth + front.clear)), it.id);
        if (hit) out.push({ ids: [it.id, hit.id], message: `The shower door hits the ${nameOf(hit)}` });
      }
    }
  }
  if (bath) {
    for (const op of liveOpenings(design)) {
      const f = frames.get(op.wall);
      if (op.type !== "door" || !f) continue;
      const h = op.hinge === "left" ? op.offset : op.offset + op.width;
      const o = op.hinge === "left" ? op.offset + op.width : op.offset;
      const q = swing(pointOn(f, h, 0.1), pointOn(f, o, 0.1), pointOn(f, h, op.width));
      const hit = floor.find((x) => x.run !== op.wall && quadsOverlap(q, quad.get(x.id)!)) ?? floor.find((x) => x.run === op.wall && quadsOverlap(q, quad.get(x.id)!));
      if (hit) out.push({ ids: [op.id, hit.id], message: `The room door hits the ${nameOf(hit)}` });
    }
  }
  return out;
}

export { isFreestandingTub };
