// Putting things anywhere: dropping and dragging in the top view, walls inside
// the room, and notes on the plan.
//
// Nothing asks for a wall first. A piece let go near a wall (of the room, or one
// drawn inside it) goes against it and turns to match; anywhere else it stands
// free where it was put. Doors, windows, mirrors and outlets need a wall, so
// they go to the nearest one, on the side they were dropped on.

import { angleGap, angleOf, insideQuad, itemCenter, itemPlacement, itemQuad, nearestFreeOffset, nearestWall, partitionFaces, partitionLength, pointOn, roomShape, runFrame, sinkHost, solidWalls, verticalSpan, wrapAngle, type RunFrame, type Vec } from "./geometry";
import { tubFaucetAt } from "./bath";
import { defaultTubFaucet } from "./fixtures";
import { mepOf, mepPoint, moveMep } from "./mep";
import { cabinetTop, dragInPlan, dropEmptyRuns, itemRun, moveGroup, moveRun, putOnFloor, slideAlongRun, standsAlone, turnRun } from "./place";
import type { DesignData, Opening, Partition, PlacedItem, PlanNote } from "./types";
import { snap } from "./units";

/** How far off a wall a piece can be let go and still go against it. */
const REACH = 8;
/** A 2x4 wall with 1/2" drywall on both sides. */
export const PARTITION_THICKNESS = 4.5;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, v));
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

/** The corner a run starts from, for a piece of this size with its middle at `c`. */
function cornerFor(it: Pick<PlacedItem, "width" | "depth">, c: Vec, angle: number): Vec {
  const r = (angle * Math.PI) / 180;
  const u = { x: Math.cos(r), y: Math.sin(r) };
  return { x: c.x - (u.x * it.width) / 2 + (u.y * it.depth) / 2, y: c.y - (u.y * it.width) / 2 - (u.x * it.depth) / 2 };
}

/** The wall a floor piece with its middle at `c` belongs against, or null when it is out on the floor. */
function wallFor(design: DesignData, it: PlacedItem, c: Vec): { frame: RunFrame; s: number } | null {
  const run = itemRun(design, it);
  let best: { frame: RunFrame; s: number; score: number } | null = null;
  for (const f of solidWalls(design)) {
    if (f.length < it.width - 0.01) continue;
    // a piece turned by hand keeps its angle unless it is square with the wall
    if (run?.turned && Math.abs(angleGap(run.rotation, angleOf(f.u))) > 5) continue;
    const s = (c.x - f.origin.x) * f.u.x + (c.y - f.origin.y) * f.u.y;
    const into = (c.x - f.origin.x) * f.n.x + (c.y - f.origin.y) * f.n.y;
    if (s < 0 || s > f.length || into < -6 || into > it.depth / 2 + REACH) continue;
    const score = Math.abs(into - it.depth / 2) - (f.id === it.run ? 4 : 0);
    if (!best || score < best.score) best = { frame: f, s, score };
  }
  return best;
}

/**
 * Puts a piece that is already in the design with its middle at `c`. `drop` finds a clear spot on the
 * wall close by; a drag follows the mouse and lines up with its neighbors. `loose` ignores the walls.
 */
export function placeAt(design: DesignData, id: string, c: Vec, newRunId: string, how: { drop?: boolean; loose?: boolean } = {}): DesignData {
  const it = design.items.find((i) => i.id === id);
  if (!it) return design;
  const riders = design.items.filter((i) => i.style === "sink" && sinkHost(design, i)?.id === id);
  const set = (d: DesignData, patch: Partial<PlacedItem>) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });

  const onRun = (f: RunFrame, s: number, patch: Partial<PlacedItem> = {}): DesignData => {
    const max = f.kind === "wall" ? f.length - it.width : Infinity;
    let offset = clamp(snap(s - it.width / 2, 0.5), 0, max);
    const now = { ...it, ...patch };
    if (how.drop) {
      const free = nearestFreeOffset(design, f.id, it.width, verticalSpan(now), offset, new Set([id]));
      if (free !== null && Math.abs(free - offset) <= Math.max(18, it.width / 2)) offset = free;
      return set(design, { ...patch, run: f.id, offset });
    }
    const d = slideAlongRun(set(design, { ...patch, run: f.id, offset }), id, 0);
    return set(d, { offset: clamp(d.items.find((i) => i.id === id)!.offset, 0, max) });
  };

  let next: DesignData;
  if (it.style === "sink") {
    // into the cabinet it is over, or hung on the nearest wall
    const host = design.items.find((i) => {
      const f = i.id !== id && i.mountHeight < 12 && ["base", "vanity"].includes(i.category) ? runFrame(design, i.run) : null;
      return !!f && insideQuad(c, itemQuad(i, f));
    });
    if (host) {
      const f = runFrame(design, host.run)!;
      const s = (c.x - f.origin.x) * f.u.x + (c.y - f.origin.y) * f.u.y;
      const middle = host.offset + host.width / 2;
      const at = Math.abs(s - middle) < 3 ? middle : s;
      next = set(design, { run: host.run, offset: snap(clamp(at - it.width / 2, host.offset, host.offset + host.width - it.width), 0.25), mountHeight: host.mountHeight + host.height - it.height });
    } else {
      const w = nearestWall(design, c);
      next = w ? onRun(w.frame, w.s, sinkHost(design, it) ? { mountHeight: 28 } : {}) : design;
    }
  } else if (it.mountHeight > 0) {
    const w = nearestWall(design, c);
    next = w ? onRun(w.frame, w.s) : design;
  } else {
    const w = how.loose ? null : wallFor(design, it, c);
    const run = itemRun(design, it);
    if (w) next = onRun(w.frame, w.s);
    else if (run && standsAlone(design, it)) {
      const now = itemCenter(design, it)!;
      next = moveRun(design, run.id, run.x + c.x - now.x, run.y + c.y - now.y);
    } else {
      const angle = itemPlacement(design, it)?.angle ?? 0;
      next = putOnFloor(design, id, { ...cornerFor(it, c, angle), angle }, newRunId);
    }
  }
  // a sink set in the cabinet goes with it
  const after = next.items.find((i) => i.id === id)!;
  if (riders.length && (after.run !== it.run || after.offset !== it.offset)) {
    const ids = new Set(riders.map((r) => r.id));
    next = { ...next, items: next.items.map((i) => (ids.has(i.id) ? { ...i, run: after.run, offset: i.offset - it.offset + after.offset } : i)) };
  }
  return dropEmptyRuns(next);
}

/** A piece dragged in the top view, dx and dy inches from where the drag started. */
export function dragFree(design: DesignData, id: string, dx: number, dy: number, newRunId: string, loose = false): DesignData {
  const it = design.items.find((i) => i.id === id);
  const c = it ? itemCenter(design, it) : null;
  if (!it || !c) return design;
  // one of several on an island slides along it until it is pulled clear
  if (itemRun(design, it) && !standsAlone(design, it) && it.style !== "sink") return dragInPlan(design, id, dx, dy, newRunId);
  return placeAt(design, id, { x: c.x + dx, y: c.y + dy }, newRunId, { loose });
}

/** Turns a piece. One against a wall comes off it first, and keeps its middle where it was. */
export function turnPiece(design: DesignData, id: string, step: number, newRunId: string): DesignData {
  const it = design.items.find((i) => i.id === id);
  const at = it ? itemPlacement(design, it) : null;
  if (!it || !at || it.mountHeight > 0) return design;
  const run = itemRun(design, it);
  if (run) return turnRun(design, run.id, wrapAngle(run.rotation + step));
  return turnRun(putOnFloor(design, id, at, newRunId), newRunId, wrapAngle(at.angle + step));
}

/** A door or window with its middle moved to `c`: onto the nearest wall, from the side it is on. */
export function openingAt(design: DesignData, op: Opening, c: Vec): Opening {
  let best: { f: RunFrame; s: number; d: number; into: number } | null = null;
  for (const f of solidWalls(design)) {
    if (f.length < op.width) continue;
    const s = clamp((c.x - f.origin.x) * f.u.x + (c.y - f.origin.y) * f.u.y, 0, f.length);
    const into = (c.x - f.origin.x) * f.n.x + (c.y - f.origin.y) * f.n.y;
    const d = dist(pointOn(f, s, 0), c);
    // the two faces of an inner wall are a few inches apart: the side the mouse is on wins
    if (!best || d < best.d - 0.01 || (Math.abs(d - best.d) < 0.01 && into > best.into)) best = { f, s, d, into };
  }
  return best ? { ...op, wall: best.f.id, offset: clamp(snap(best.s - op.width / 2, 0.5), 0, best.f.length - op.width) } : op;
}
export const openingCenter = (design: DesignData, op: Opening): Vec | null => {
  const f = runFrame(design, op.wall);
  return f ? pointOn(f, op.offset + op.width / 2, 0) : null;
};

// ---------- walls inside the room ----------

/** Every wall line a new wall can run into: the inside of the room, and the faces of the other inner walls. */
function wallLines(design: DesignData, skip?: string): [Vec, Vec][] {
  const pts = roomShape(design.room).inner;
  return [
    ...pts.map((p, i) => [p, pts[(i + 1) % pts.length]] as [Vec, Vec]),
    ...(design.partitions ?? []).filter((p) => p.id !== skip).flatMap((p) => partitionFaces(design, p).map((f) => [f.origin, pointOn(f, f.length, 0)] as [Vec, Vec])),
  ];
}

/** The distances at which a line from `a` along `u` meets a wall. */
function hits(design: DesignData, a: Vec, u: Vec, skip?: string): number[] {
  const out: number[] = [];
  for (const [p, q] of wallLines(design, skip)) {
    const ex = q.x - p.x, ey = q.y - p.y;
    const det = u.x * ey - u.y * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / det;
    const k = ((p.x - a.x) * u.y - (p.y - a.y) * u.x) / det;
    if (t > 0.5 && k > -0.001 && k < 1.001) out.push(t);
  }
  return out.sort((x, y) => x - y);
}

/** The clear distance straight out from a wall face to whatever wall is across from it. */
export const clearAcross = (design: DesignData, f: RunFrame, s: number): number | null => hits(design, pointOn(f, s, 0), f.n, f.partition)[0] ?? null;

/** Where a wall starts: a corner or the end of another wall when close to one, on a wall, or the nearest inch. */
export function wallStart(design: DesignData, p: Vec, tol: number, skip?: string): Vec {
  const ends = [...(design.partitions ?? []).filter((x) => x.id !== skip).flatMap((x) => [{ x: x.x0, y: x.y0 }, { x: x.x1, y: x.y1 }])];
  const near = ends.filter((e) => dist(e, p) <= tol).sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (near) return near;
  const w = nearestWall(design, p, tol);
  if (w) return pointOn(w.frame, Math.round(w.s), 0);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

/** Where a wall from `a` ends for this mouse position: square directions, stopping at the walls it reaches. */
export function wallEnd(design: DesignData, a: Vec, mouse: Vec, o: { length: number | null; free: boolean; tol: number; skip?: string }): Vec {
  if (dist(a, mouse) < 0.5) return a;
  const base = angleOf(roomShape(design.room).walls[0].u);
  const raw = (Math.atan2(mouse.y - a.y, mouse.x - a.x) * 180) / Math.PI;
  const heading = ((o.free ? raw : base + Math.round((raw - base) / 15) * 15) * Math.PI) / 180;
  const tidy = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);
  const u = { x: tidy(Math.cos(heading)), y: tidy(Math.sin(heading)) };
  const along = Math.max(0, (mouse.x - a.x) * u.x + (mouse.y - a.y) * u.y);
  let len = o.length ?? Math.round(along);
  if (o.length === null) {
    const hit = hits(design, a, u, o.skip).filter((h) => Math.abs(h - along) <= o.tol).sort((x, y) => Math.abs(x - along) - Math.abs(y - along))[0];
    if (hit !== undefined) len = hit;
  }
  return { x: a.x + u.x * len, y: a.y + u.y * len };
}

/** Puts a changed inner wall back in the design. What is on it stays where it was in the room, as far as the wall still reaches. */
export function setPartition(design: DesignData, next: Partition): DesignData {
  const prev = design.partitions?.find((p) => p.id === next.id);
  if (!prev || partitionLength(next) < 1) return design;
  const d: DesignData = { ...design, partitions: design.partitions!.map((p) => (p.id === next.id ? next : p)) };
  const before = partitionFaces(design, prev);
  const after = partitionFaces(d, next);
  const same = Math.abs(before[0].u.x - after[0].u.x) + Math.abs(before[0].u.y - after[0].u.y) < 0.001;
  const move = (run: string | null, offset: number, width: number) => {
    const i = before.findIndex((f) => f.id === run);
    if (i < 0) return offset;
    const shift = same ? (before[i].origin.x - after[i].origin.x) * after[i].u.x + (before[i].origin.y - after[i].origin.y) * after[i].u.y : 0;
    return clamp(offset + shift, 0, after[i].length - width);
  };
  return {
    ...d,
    openings: d.openings.map((o) => ({ ...o, offset: move(o.wall, o.offset, o.width) })),
    items: d.items.map((i) => ({ ...i, offset: move(i.run, i.offset, i.width) })),
    ...(d.mep ? { mep: { ...d.mep, items: d.mep.items.map((m) => ({ ...m, offset: move(m.wall, m.offset, 0) })) } } : {}),
  };
}

/** Moves an inner wall bodily, with what is on it. An end that comes close to a wall touches it. */
export function movePartition(design: DesignData, id: string, dx: number, dy: number): DesignData {
  const p = design.partitions?.find((x) => x.id === id);
  if (!p) return design;
  const half = partitionLength(p) / 2;
  const [f] = partitionFaces(design, p);
  let mx = snap(dx, 0.5), my = snap(dy, 0.5);
  const mid = { x: (p.x0 + p.x1) / 2 + mx, y: (p.y0 + p.y1) / 2 + my };
  for (const k of [-1, 1]) {
    const gap = hits(design, mid, { x: f.u.x * k, y: f.u.y * k }, id).map((h) => h - half).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    if (gap !== undefined && Math.abs(gap) < 4) { mx += f.u.x * k * gap; my += f.u.y * k * gap; break; }
  }
  return { ...design, partitions: design.partitions!.map((x) => (x.id === id ? { ...x, x0: p.x0 + mx, y0: p.y0 + my, x1: p.x1 + mx, y1: p.y1 + my } : x)) };
}

/** Takes an inner wall out. Its doors, windows and outlets go with it; the pieces against it stay where they stand. */
export function removePartition(design: DesignData, id: string, makeId: () => string): DesignData {
  const on = (run: string | null) => run === `${id}:a` || run === `${id}:b`;
  const at = design.items.filter((i) => on(i.run)).map((i) => ({ i, spot: itemPlacement(design, i)!, c: itemCenter(design, i)! }));
  let d: DesignData = {
    ...design,
    openings: design.openings.filter((o) => !on(o.wall)),
    ...(design.mep ? { mep: { ...design.mep, items: design.mep.items.filter((m) => !on(m.wall)) } } : {}),
  };
  for (const { i, spot } of at) if (i.mountHeight <= 0) d = putOnFloor(d, i.id, spot, makeId());
  d = { ...d, partitions: d.partitions?.filter((p) => p.id !== id) };
  for (const { i, c } of at) if (i.mountHeight > 0) d = placeAt(d, i.id, c, makeId(), { drop: true });
  return d;
}

// ---------- a tub's faucet ----------

/** The plumbing plan's faucet symbol follows the faucet it was laid out for. */
export function faucetPlumbing(before: DesignData, after: DesignData, id: string): DesignData {
  const a = before.items.find((i) => i.id === id), b = after.items.find((i) => i.id === id);
  const fa = a && runFrame(before, a.run), fb = b && runFrame(after, b.run);
  const was = a && tubFaucetAt(a), now = b && tubFaucetAt(b);
  if (!after.mep || !fa || !fb || !was || !now || was.mount !== now.mount) return after;
  const p = pointOn(fa, was.s, was.t), q = pointOn(fb, now.s, now.t);
  return { ...after, mep: { ...after.mep, items: after.mep.items.map((m) => {
    if (now.mount === "wall") return m.kind === "shower_valve" && m.tag === "TUB" && m.wall === a.run && Math.abs((m.offset ?? 0) - was.s) < 3 ? { ...m, offset: now.s } : m;
    return m.kind === "tub_faucet" && m.x !== undefined && m.y !== undefined && dist({ x: m.x, y: m.y }, p) < 3 ? { ...m, x: q.x, y: q.y } : m;
  }) } };
}

/** Drags a tub's faucet by (dx, dy) on the plan. It goes anywhere on the floor around the tub, along the wall, or around the rim. */
export function moveFaucet(design: DesignData, id: string, dx: number, dy: number): DesignData {
  const it = design.items.find((i) => i.id === id);
  const f = it && runFrame(design, it.run);
  const was = it && tubFaucetAt(it);
  if (!it || !f || !was) return design;
  const at = {
    s: snap(was.s + dx * f.u.x + dy * f.u.y - it.offset - it.width / 2, 0.5),
    t: snap(was.t + dx * f.n.x + dy * f.n.y - it.depth / 2, 0.5),
  };
  const next = { ...design, items: design.items.map((i) => (i.id === id ? { ...i, tubFaucet: { ...(it.tubFaucet ?? defaultTubFaucet(it)), at } } : i)) };
  return faucetPlumbing(design, next, id);
}

// ---------- notes ----------

/** The numbered notes, in the order they print beside the plan. */
export const keyNotes = (design: DesignData): PlanNote[] => (design.planNotes ?? []).filter((n) => n.kind === "key");

export function setNote(design: DesignData, id: string, patch: Partial<PlanNote>): DesignData {
  return { ...design, planNotes: (design.planNotes ?? []).map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}

/** Moves everything selected together: pieces as in place.ts, and inner walls, symbols and notes with them. */
export function moveAll(design: DesignData, ids: Set<string>, dx: number, dy: number, along?: number): DesignData {
  const walls = (design.partitions ?? []).filter((p) => ids.has(p.id));
  // what is on a wall that moves is carried by it
  const carried = (run: string | null) => walls.some((p) => run === `${p.id}:a` || run === `${p.id}:b`);
  const own = new Set([...ids].filter((id) => !carried(design.items.find((i) => i.id === id)?.run ?? design.openings.find((o) => o.id === id)?.wall ?? null)));
  let d = moveGroup(design, own, dx, dy, along);
  for (const p of walls) d = movePartition(d, p.id, dx, dy);
  if (design.mep?.items.some((m) => ids.has(m.id))) {
    d = { ...d, mep: { ...mepOf(d), items: mepOf(d).items.map((m) => {
      if (!ids.has(m.id) || carried(m.wall)) return m;
      const { p } = mepPoint(design, m);
      return { ...moveMep(d, m, { x: p.x + dx, y: p.y + dy }), auto: false };
    }) } };
  }
  if (design.planNotes?.some((n) => ids.has(n.id))) {
    const by = (v: number | undefined, k: number) => (v === undefined ? undefined : v + k);
    d = { ...d, planNotes: d.planNotes!.map((n) => (ids.has(n.id) ? { ...n, x: by(n.x, dx), y: by(n.y, dy), tx: by(n.tx, dx), ty: by(n.ty, dy) } : n)) };
  }
  return d;
}

/** The height a new wall-hung piece goes at: cabinets to the top, anything else where the catalog says, under the ceiling. */
export const hangAt = (design: DesignData, category: string, mount: number, height: number) =>
  mount <= 0 ? 0 : category === "wall" ? Math.max(0, cabinetTop(design) - height) : Math.min(mount, Math.max(0, design.room.ceiling - height));
