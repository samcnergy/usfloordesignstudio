// Room geometry. Top view coordinates: x to the right, y down. The room is a
// list of walls walked clockwise, starting with Wall A at the origin heading
// right (or turned by room.rotation). Any number of walls and any corner angle;
// the last wall closes the shape.
//
// Every wall and island is a "run". A run has an origin (its left end as seen
// by someone standing in the room facing it), a unit vector u pointing to the
// right along the run, and a unit vector n pointing from the wall into the
// room (the direction the cabinet fronts face). Cabinets on a run are placed
// by offset along u, so walls and islands share one placement model.

import { bathProblems } from "./bath";
import type { DesignData, Island, Opening, Partition, PlacedItem, Room, Wall, WallId } from "./types";
import { liveOpenings } from "./types";
import { fmtIn } from "./units";

export interface Vec {
  x: number;
  y: number;
}

export interface RunFrame {
  id: string;
  kind: "wall" | "island";
  label: string;
  origin: Vec;
  u: Vec;
  n: Vec;
  length: number;
  open?: boolean;
  /** One face of a wall inside the room: that wall's id and thickness. */
  partition?: string;
  thickness?: number;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface WallGeom extends RunFrame {
  index: number;
  letter: string;
  end: Vec;
  /** Corner angle inside the room at the end of this wall, as drawn. */
  corner: number;
  /** Outside face of the wall: start and end, mitred at the corners. */
  outerStart: Vec;
  outerEnd: Vec;
  /** The closing wall and the corners on either side of it are worked out, not typed. */
  computed: { length: boolean; corner: boolean };
}

export interface RoomShape {
  walls: WallGeom[];
  bounds: Rect; // outside faces of the walls
  inner: Vec[];
  issue: string | null;
}

const ISLAND_MIN_LENGTH = 24;
export const MAX_WALLS = 26;
const EPS = 0.01;

export function wallLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

function rad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function turnBetween(a: Vec, b: Vec): number {
  return (Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y) * 180) / Math.PI;
}

function roundAngle(v: number): number {
  return Math.round(v * 100) / 100;
}

function intersect(p1: Vec, u1: Vec, p2: Vec, u2: Vec): Vec | null {
  const den = u1.x * u2.y - u1.y * u2.x;
  if (Math.abs(den) < 1e-9) return null;
  const a = ((p2.x - p1.x) * u2.y - (p2.y - p1.y) * u2.x) / den;
  return { x: p1.x + u1.x * a, y: p1.y + u1.y * a };
}

function segmentsCross(a0: Vec, a1: Vec, b0: Vec, b1: Vec): boolean {
  const d = (p: Vec, q: Vec, r: Vec) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = d(b0, b1, a0);
  const d2 = d(b0, b1, a1);
  const d3 = d(a0, a1, b0);
  const d4 = d(a0, a1, b1);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

const shapeCache = new WeakMap<Room, RoomShape>();

/** Walks the walls and works out the closing wall, the corners as drawn, and the outside faces. */
export function roomShape(room: Room): RoomShape {
  const cached = shapeCache.get(room);
  if (cached) return cached;
  const src: Wall[] = room.walls;
  const N = src.length;
  const t = room.wallThickness;
  const starts: Vec[] = [];
  const dirs: Vec[] = [];
  const lengths: number[] = [];
  let p: Vec = { x: 0, y: 0 };
  let heading = room.rotation ?? 0;
  for (let i = 0; i < N - 1; i++) {
    const u = { x: Math.cos(rad(heading)), y: Math.sin(rad(heading)) };
    starts.push(p);
    dirs.push(u);
    lengths.push(Math.max(0, src[i].length));
    p = { x: p.x + u.x * lengths[i], y: p.y + u.y * lengths[i] };
    if (i < N - 2) heading += 180 - src[i].corner;
  }
  // the last wall runs from wherever the others end back to the start of Wall A
  const closing = Math.hypot(p.x, p.y);
  starts.push(p);
  dirs.push(closing > EPS ? { x: -p.x / closing, y: -p.y / closing } : { x: 1, y: 0 });
  lengths.push(closing);

  const corners = src.map((w, i) => {
    if (i < N - 2) return w.corner;
    const next = dirs[(i + 1) % N];
    return roundAngle(180 - turnBetween(dirs[i], next));
  });

  // outside face: each wall's inside line pushed out by the wall thickness, mitred where neighbors meet
  const outer: Vec[] = [];
  for (let i = 0; i < N; i++) {
    const prev = (i + N - 1) % N;
    const ni = { x: -dirs[i].y, y: dirs[i].x };
    const np = { x: -dirs[prev].y, y: dirs[prev].x };
    const a = { x: starts[i].x - ni.x * t, y: starts[i].y - ni.y * t };
    const b = { x: starts[i].x - np.x * t, y: starts[i].y - np.y * t };
    const hit = intersect(b, dirs[prev], a, dirs[i]);
    // very sharp corners would push the mitre far out; square them off instead
    outer.push(hit && Math.hypot(hit.x - starts[i].x, hit.y - starts[i].y) < t * 4 ? hit : a);
  }

  const walls: WallGeom[] = src.map((w, i) => {
    const u = dirs[i];
    const end = { x: starts[i].x + u.x * lengths[i], y: starts[i].y + u.y * lengths[i] };
    const n = { x: -u.y, y: u.x };
    const outerEndRaw = outer[(i + 1) % N];
    return {
      id: w.id,
      kind: "wall",
      label: `Wall ${wallLetter(i)}`,
      letter: wallLetter(i),
      index: i,
      origin: starts[i],
      u,
      n,
      length: lengths[i],
      open: !!w.open,
      end,
      corner: corners[i],
      outerStart: outer[i],
      outerEnd: outerEndRaw,
      computed: { length: i === N - 1, corner: i >= N - 2 },
    };
  });

  let area = 0;
  for (let i = 0; i < N; i++) {
    const a = starts[i];
    const b = starts[(i + 1) % N];
    area += a.x * b.y - b.x * a.y;
  }
  let issue: string | null = null;
  if (closing < 1) issue = `Wall ${wallLetter(N - 1)} has no length. The other walls already close the room.`;
  else if (area <= 0) issue = "The walls wind the wrong way. Check the corner angles: a normal corner is 90°, the inside corner of an L is 270°.";
  else {
    outerLoop: for (let i = 0; i < N; i++) {
      for (let j = i + 2; j < N; j++) {
        if (i === 0 && j === N - 1) continue;
        if (segmentsCross(starts[i], walls[i].end, starts[j], walls[j].end)) {
          issue = `Wall ${wallLetter(i)} crosses Wall ${wallLetter(j)}. Check the lengths and corners.`;
          break outerLoop;
        }
      }
    }
  }

  const xs = outer.map((v) => v.x).concat(starts.map((v) => v.x));
  const ys = outer.map((v) => v.y).concat(starts.map((v) => v.y));
  const shape: RoomShape = {
    walls,
    bounds: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    inner: starts,
    issue,
  };
  shapeCache.set(room, shape);
  return shape;
}

export function wallGeom(room: Room, wall: WallId): WallGeom | null {
  return roomShape(room).walls.find((w) => w.id === wall) ?? null;
}

export function isWall(room: Room, run: string): boolean {
  return room.walls.some((w) => w.id === run);
}

export function wallLength(room: Room, wall: WallId): number {
  return wallGeom(room, wall)?.length ?? 0;
}

export function wallLabel(room: Room, wall: WallId): string {
  return wallGeom(room, wall)?.label ?? "Wall";
}

export function wallFrame(room: Room, wall: WallId): RunFrame | null {
  return wallGeom(room, wall);
}

/** Middle of the floor, for dropping new islands. */
export function roomCenter(room: Room): Vec {
  const pts = roomShape(room).inner;
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const c = p.x * q.y - q.x * p.y;
    a += c;
    cx += (p.x + q.x) * c;
    cy += (p.y + q.y) * c;
  }
  if (Math.abs(a) < EPS) return { x: 0, y: 0 };
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/** Direction a run points, from its angle in degrees clockwise from pointing right. */
export function islandUnit(rotation: number): Vec {
  const r = rad(rotation);
  return { x: Math.cos(r), y: Math.sin(r) };
}

/** Degrees clockwise from pointing right, as stored on a run. */
export function angleOf(u: Vec): number {
  return wrapAngle((Math.atan2(u.y, u.x) * 180) / Math.PI);
}

/** The same angle written between 0 and 360. */
export function wrapAngle(deg: number): number {
  return ((roundAngle(deg) % 360) + 360) % 360;
}

/** How far apart two angles are, between -180 and 180. */
export function angleGap(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

export function islandLength(design: DesignData, islandId: string): number {
  let len = 0;
  for (const it of design.items) if (it.run === islandId) len = Math.max(len, it.offset + it.width);
  return Math.max(len, ISLAND_MIN_LENGTH);
}

/** How deep a run is: the deepest piece on it, and never less than a counter. */
export function islandDepth(design: DesignData, islandId: string): number {
  let depth = 24;
  for (const it of design.items) if (it.run === islandId) depth = Math.max(depth, it.depth);
  return depth;
}

export function islandFrame(design: DesignData, island: Island): RunFrame {
  const u = islandUnit(island.rotation);
  return {
    id: island.id,
    kind: "island",
    label: island.name,
    origin: { x: island.x, y: island.y },
    u,
    n: { x: -u.y, y: u.x },
    length: islandLength(design, island.id),
  };
}

// ---------- walls inside the room ----------

const FACE = /:(a|b)$/;
export const partitionLength = (p: Partition) => Math.hypot(p.x1 - p.x0, p.y1 - p.y0);

/** The two faces of an inner wall, as runs: face a looks one way, face b the other. */
export function partitionFaces(design: DesignData, p: Partition): [RunFrame, RunFrame] {
  const length = partitionLength(p);
  const u = length > EPS ? { x: (p.x1 - p.x0) / length, y: (p.y1 - p.y0) / length } : { x: 1, y: 0 };
  const n = { x: -u.y, y: u.x };
  const h = p.thickness / 2;
  const label = `Inner wall ${(design.partitions ?? []).findIndex((x) => x.id === p.id) + 1}`;
  const base = { kind: "wall" as const, length, partition: p.id, thickness: p.thickness };
  return [
    { ...base, id: `${p.id}:a`, label, origin: { x: p.x0 + n.x * h, y: p.y0 + n.y * h }, u, n },
    { ...base, id: `${p.id}:b`, label: `${label}, other side`, origin: { x: p.x1 - n.x * h, y: p.y1 - n.y * h }, u: { x: -u.x, y: -u.y }, n: { x: -n.x, y: -n.y } },
  ];
}

/** The floor an inner wall stands on. Where it meets the end of another one, it runs on to fill the corner. */
export function partitionQuad(design: DesignData, p: Partition): Vec[] {
  const [a] = partitionFaces(design, p);
  const meets = (x: number, y: number) => (design.partitions ?? []).some((q) => q.id !== p.id && (Math.hypot(q.x0 - x, q.y0 - y) < 0.5 || Math.hypot(q.x1 - x, q.y1 - y) < 0.5));
  const h = p.thickness / 2;
  return runQuad(a, meets(p.x0, p.y0) ? -h : 0, a.length + (meets(p.x1, p.y1) ? h : 0), -p.thickness, 0);
}

/** Every wall a piece can go on: the walls of the room that are not open, then both faces of each inner wall. */
export function solidWalls(design: DesignData): RunFrame[] {
  return [...roomShape(design.room).walls.filter((w) => !w.open), ...(design.partitions ?? []).flatMap((p) => partitionFaces(design, p))];
}

/** The wall face nearest to a point: how far along it, how far out from it (negative: behind it), and the distance. */
export function nearestWall(design: DesignData, p: Vec, within = Infinity): { frame: RunFrame; s: number; into: number; d: number } | null {
  let best: { frame: RunFrame; s: number; into: number; d: number } | null = null;
  for (const f of solidWalls(design)) {
    const dx = p.x - f.origin.x;
    const dy = p.y - f.origin.y;
    const s = Math.max(0, Math.min(f.length, dx * f.u.x + dy * f.u.y));
    const into = dx * f.n.x + dy * f.n.y;
    const q = pointOn(f, s, 0);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= within && (!best || d < best.d - EPS || (d < best.d + EPS && into > best.into))) best = { frame: f, s, into, d };
  }
  return best;
}

/** The other face of an inner wall, or null for a wall of the room. */
export const otherFace = (run: string): string | null => (FACE.test(run) ? run.replace(FACE, (m) => (m === ":a" ? ":b" : ":a")) : null);

/** The doors and windows seen on a run. One set from the other side of an inner wall is turned around to match. */
export function openingsOn(design: DesignData, run: string): Opening[] {
  const other = otherFace(run);
  const len = other ? (runFrame(design, run)?.length ?? 0) : 0;
  return liveOpenings(design).flatMap((o) =>
    o.wall === run ? [o] : other && o.wall === other ? [{ ...o, wall: run, offset: len - o.offset - o.width, hinge: o.hinge === "left" ? "right" as const : "left" as const }] : []);
}

/** True when this floor area is inside the room and clear of the inner walls. */
export function onOpenFloor(design: DesignData, q: Vec[]): boolean {
  return q.every((p) => insideRoom(design.room, p)) && !(design.partitions ?? []).some((w) => quadsOverlap(q, partitionQuad(design, w)));
}

export function runFrame(design: DesignData, run: string): RunFrame | null {
  if (isWall(design.room, run)) return wallFrame(design.room, run);
  if (FACE.test(run)) {
    const p = design.partitions?.find((x) => x.id === run.slice(0, -2));
    return p ? partitionFaces(design, p)[run.endsWith("a") ? 0 : 1] : null;
  }
  const island = design.islands.find((i) => i.id === run);
  return island ? islandFrame(design, island) : null;
}

export function allFrames(design: DesignData): RunFrame[] {
  return [...roomShape(design.room).walls, ...(design.partitions ?? []).flatMap((p) => partitionFaces(design, p)), ...design.islands.map((i) => islandFrame(design, i))];
}

export function pointOn(frame: RunFrame, s: number, t: number): Vec {
  return {
    x: frame.origin.x + frame.u.x * s + frame.n.x * t,
    y: frame.origin.y + frame.u.y * s + frame.n.y * t,
  };
}

/** Corner points of the area covering s in [s0, s1] along the run and t in [t0, t1] into the room. */
export function runQuad(frame: RunFrame, s0: number, s1: number, t0: number, t1: number): Vec[] {
  return [pointOn(frame, s0, t0), pointOn(frame, s1, t0), pointOn(frame, s1, t1), pointOn(frame, s0, t1)];
}

export function itemQuad(item: PlacedItem, frame: RunFrame): Vec[] {
  return runQuad(frame, item.offset, item.offset + item.width, 0, item.depth);
}

export function pointsAttr(pts: Vec[]): string {
  return pts.map((p) => `${p.x},${p.y}`).join(" ");
}

/** Axis-aligned rectangle covering s in [s0, s1] along the run and t in [t0, t1] into the room. */
export function runRect(frame: RunFrame, s0: number, s1: number, t0: number, t1: number): Rect {
  const a = pointOn(frame, s0, t0);
  const b = pointOn(frame, s1, t1);
  return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
}

export function itemRect(item: PlacedItem, frame: RunFrame): Rect {
  return runRect(frame, item.offset, item.offset + item.width, 0, item.depth);
}

/** Rectangle of the whole island including any pieces, for drawing its outline. */
export function islandRect(design: DesignData, island: Island): Rect {
  const frame = islandFrame(design, island);
  return runRect(frame, 0, frame.length, 0, islandDepth(design, island.id));
}

/** Middle of a run's floor area. A run turns around this point, so it stays put. */
export function runPivot(design: DesignData, island: Island): Vec {
  const frame = islandFrame(design, island);
  return pointOn(frame, frame.length / 2, islandDepth(design, island.id) / 2);
}

/** Where a piece stands in room coordinates: the left end of its back line, and the angle it runs at. */
export function itemPlacement(design: DesignData, item: PlacedItem): { x: number; y: number; angle: number } | null {
  const frame = runFrame(design, item.run);
  if (!frame) return null;
  const p = pointOn(frame, item.offset, 0);
  return { x: p.x, y: p.y, angle: angleOf(frame.u) };
}

/** The piece's own middle on the floor, for turning it or reading its position. */
export function itemCenter(design: DesignData, item: PlacedItem): Vec | null {
  const frame = runFrame(design, item.run);
  return frame ? pointOn(frame, item.offset + item.width / 2, item.depth / 2) : null;
}

/** Inside the room, measured to the inside faces of the walls. */
export function insideRoom(room: Room, p: Vec): boolean {
  const pts = roomShape(room).inner;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Convex outlines overlap by more than a hair (separating axis test). */
export function quadsOverlap(a: Vec[], b: Vec[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (len < 1e-9) continue;
      const ax = -(q.y - p.y) / len;
      const ay = (q.x - p.x) / len;
      let aMin = Infinity;
      let aMax = -Infinity;
      let bMin = Infinity;
      let bMax = -Infinity;
      for (const v of a) {
        const d = v.x * ax + v.y * ay;
        aMin = Math.min(aMin, d);
        aMax = Math.max(aMax, d);
      }
      for (const v of b) {
        const d = v.x * ax + v.y * ay;
        bMin = Math.min(bMin, d);
        bMax = Math.max(bMax, d);
      }
      if (aMax <= bMin + EPS || bMax <= aMin + EPS) return false;
    }
  }
  return true;
}

function spansOverlap(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 - EPS && b0 < a1 - EPS;
}

export function verticalSpan(item: PlacedItem): [number, number] {
  return [item.mountHeight, item.mountHeight + item.height];
}

export function openingSpan(op: Opening): [number, number] {
  return op.type === "window" ? [op.sill, op.sill + op.height] : [0, op.height];
}

/** The cabinet a drop-in sink sits in, or null when the sink hangs on the wall by itself. */
export function sinkHost(design: DesignData, sink: PlacedItem): PlacedItem | null {
  const c = sink.offset + sink.width / 2;
  return design.items.find((i) => i.run === sink.run && i.id !== sink.id && i.mountHeight < 12 && ["base", "vanity"].includes(i.category) && c > i.offset && c < i.offset + i.width) ?? null;
}

export interface Problem {
  ids: string[];
  message: string;
}

export function runLabel(design: DesignData, run: string): string {
  if (isWall(design.room, run)) return wallLabel(design.room, run);
  return runFrame(design, run)?.label ?? "Island";
}

/** Everything that would not build as drawn: overlaps, pieces past a wall end, pieces blocking a door or window. */
export function findProblems(design: DesignData): Problem[] {
  const problems: Problem[] = [];
  const frames = new Map(allFrames(design).map((f) => [f.id, f]));
  const quads = new Map<string, Vec[]>();
  for (const it of design.items) {
    const f = frames.get(it.run);
    if (f) quads.set(it.id, itemQuad(it, f));
  }

  for (const it of design.items) {
    const f = frames.get(it.run);
    if (f?.kind === "wall") {
      if (it.offset < -EPS || it.offset + it.width > f.length + EPS) {
        problems.push({ ids: [it.id], message: `${itemLabel(it)} runs past the end of ${f.label}` });
      }
      if (f.open && it.mountHeight > 0) {
        problems.push({ ids: [it.id], message: `${itemLabel(it)} hangs on ${f.label}, which is open` });
      }
    }
    const [, v1] = verticalSpan(it);
    if (v1 > design.room.ceiling + EPS) {
      problems.push({ ids: [it.id], message: `${itemLabel(it)} is taller than the ceiling` });
    }
    if (f?.kind === "island") {
      const middle = itemCenter(design, it);
      if (middle && !insideRoom(design.room, middle)) {
        problems.push({ ids: [it.id], message: `${itemLabel(it)} stands outside the room` });
      }
    }
  }

  const items = design.items;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const qa = quads.get(a.id);
      const qb = quads.get(b.id);
      if (!qa || !qb) continue;
      const [a0, a1] = verticalSpan(a);
      const [b0, b1] = verticalSpan(b);
      if (a.style === "sink" ? sinkHost(design, a)?.id === b.id : b.style === "sink" && sinkHost(design, b)?.id === a.id) continue;
      if (spansOverlap(a0, a1, b0, b1) && quadsOverlap(qa, qb)) {
        problems.push({ ids: [a.id, b.id], message: `${itemLabel(a)} overlaps ${itemLabel(b)}` });
      }
    }
  }

  for (const w of design.partitions ?? []) {
    const body = partitionQuad(design, w);
    for (const it of items) {
      const q = quads.get(it.id);
      if (q && quadsOverlap(q, body)) problems.push({ ids: [it.id], message: `${itemLabel(it)} runs into ${partitionFaces(design, w)[0].label}` });
    }
  }

  for (const op of liveOpenings(design)) {
    const f = frames.get(op.wall);
    if (!f) {
      problems.push({ ids: [op.id], message: `A ${op.type} is on a wall that was removed` });
      continue;
    }
    const [o0, o1] = openingSpan(op);
    for (const it of items) {
      const here = it.run === op.wall ? op : it.run === otherFace(op.wall) ? openingsOn(design, it.run).find((o) => o.id === op.id) : undefined;
      if (!here) continue;
      const [v0, v1] = verticalSpan(it);
      if (spansOverlap(it.offset, it.offset + it.width, here.offset, here.offset + here.width) && spansOverlap(v0, v1, o0, o1)) {
        const what = op.type === "window" ? "window" : op.type === "door" ? "door" : "opening";
        problems.push({ ids: [it.id, op.id], message: `${itemLabel(it)} blocks the ${what} on ${f.label}` });
      }
    }
    if (op.offset < -EPS || op.offset + op.width > f.length + EPS) {
      problems.push({ ids: [op.id], message: `A ${op.type} runs past the end of ${f.label}` });
    }
    if (f.open) problems.push({ ids: [op.id], message: `A ${op.type} is on ${f.label}, which is open` });
  }
  // a wall cabinet or hood that runs up into a soffit
  for (const so of design.soffits ?? []) {
    for (const it of items) {
      if (it.run !== so.wall || it.mountHeight <= 0) continue;
      if (spansOverlap(it.offset, it.offset + it.width, so.s0, so.s1) && it.mountHeight + it.height > so.bottom + EPS) {
        problems.push({ ids: [it.id], message: `${itemLabel(it)} runs up into the soffit on ${frames.get(so.wall)?.label ?? "its wall"}` });
      }
    }
  }
  problems.push(...bathProblems(design));
  return problems;
}

function num(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100).replace(/^0\./, ".");
}

/** The vanity without a sink that comes with the program. It is made to any width, so its label and name follow the width typed. */
export const isPlainVanity = (item: { productId?: string }) => !!item.productId?.startsWith("fx-vanity-");

export const itemName = (item: Pick<PlacedItem, "name" | "width"> & { productId?: string }) => (isPlainVanity(item) ? `Vanity without a sink, ${fmtIn(item.width)} wide` : item.name);

/** Shop label: the SKU for catalog products (B12, W3036, UT188424); built from the size for older designs. */
export function itemLabel(item: Pick<PlacedItem, "code" | "style" | "category" | "width" | "height"> & { productId?: string }): string {
  if (isPlainVanity(item)) return `VANITY${num(item.width)}`;
  if (item.productId) return item.code;
  if (item.style === "panel") return `${item.code}${num(item.height)}`;
  const showHeight = item.category === "wall" || item.category === "tall" || (item.category === "filler" && item.height !== 34.5);
  return `${item.code}${num(item.width)}${showHeight ? num(item.height) : ""}`;
}

/**
 * The ends of a wall taken by the pieces on the walls either side that reach into the corner, at the
 * heights in `span`. Without this, a new piece could land inside the fridge or cabinets around a corner.
 */
export function cornerTaken(design: DesignData, run: string, span: [number, number], ignoreId?: string): [number, number][] {
  const out: [number, number][] = [];
  // an inner wall standing against this one takes its thickness out of it
  const own = runFrame(design, run);
  for (const p of design.partitions ?? []) {
    if (!own || own.partition === p.id) continue;
    const at = partitionQuad(design, p).map((v) => ({ s: (v.x - own.origin.x) * own.u.x + (v.y - own.origin.y) * own.u.y, t: (v.x - own.origin.x) * own.n.x + (v.y - own.origin.y) * own.n.y }));
    if (Math.min(...at.map((v) => v.t)) < 12 && Math.max(...at.map((v) => v.t)) > 0.5) out.push([Math.min(...at.map((v) => v.s)), Math.max(...at.map((v) => v.s))]);
  }
  const walls = roomShape(design.room).walls;
  const i = walls.findIndex((w) => w.id === run);
  if (i < 0) return out;
  const frame = walls[i];
  const reach = (w: RunFrame, atEnd: boolean) => {
    if (w.open || w.id === run) return 0;
    let d = 0;
    for (const it of design.items) {
      if (it.run !== w.id || it.id === ignoreId) continue;
      const [v0, v1] = verticalSpan(it);
      if (!spansOverlap(v0, v1, span[0], span[1])) continue;
      const near = atEnd ? it.offset + it.width > w.length - it.depth - EPS : it.offset < it.depth + EPS;
      if (near) d = Math.max(d, it.depth);
    }
    return d;
  };
  const before = reach(walls[(i - 1 + walls.length) % walls.length], true);
  const after = reach(walls[(i + 1) % walls.length], false);
  if (before > 0) out.push([-1, before]);
  if (after > 0) out.push([frame.length - after, frame.length + 1]);
  return out;
}

/** First offset on the run where a piece of this width fits without hitting anything at the same height. */
export function firstFreeOffset(design: DesignData, run: string, width: number, span: [number, number], ignoreId?: string): number {
  const frame = runFrame(design, run);
  if (!frame) return 0;
  const taken: [number, number][] = [];
  for (const it of design.items) {
    if (it.run !== run || it.id === ignoreId) continue;
    const [v0, v1] = verticalSpan(it);
    if (spansOverlap(v0, v1, span[0], span[1])) taken.push([it.offset, it.offset + it.width]);
  }
  if (frame.kind === "wall") {
    for (const op of openingsOn(design, run)) {
      const [o0, o1] = openingSpan(op);
      if (spansOverlap(o0, o1, span[0], span[1])) taken.push([op.offset, op.offset + op.width]);
    }
    taken.push(...cornerTaken(design, run, span, ignoreId));
  }
  taken.sort((a, b) => a[0] - b[0]);
  let cursor = 0;
  for (const [s0, s1] of taken) {
    if (s0 - cursor >= width - EPS) return cursor;
    cursor = Math.max(cursor, s1);
  }
  return cursor;
}

/**
 * The free offset on the run nearest to where a piece was dropped (owner, 2026-11-21: drag from the
 * catalog). A spot that would hit something at the same height slides to the closest one that does not.
 */
export function nearestFreeOffset(design: DesignData, run: string, width: number, span: [number, number], desired: number, ignore?: Set<string>): number | null {
  const frame = runFrame(design, run);
  if (!frame) return Math.max(0, desired);
  const taken: [number, number][] = [];
  for (const it of design.items) {
    if (it.run !== run || ignore?.has(it.id)) continue;
    const [v0, v1] = verticalSpan(it);
    if (spansOverlap(v0, v1, span[0], span[1])) taken.push([it.offset, it.offset + it.width]);
  }
  const wall = frame.kind === "wall";
  if (wall) {
    for (const op of openingsOn(design, run)) {
      const [o0, o1] = openingSpan(op);
      if (spansOverlap(o0, o1, span[0], span[1])) taken.push([op.offset, op.offset + op.width]);
    }
  }
  if (wall) taken.push(...cornerTaken(design, run, span, ignore ? [...ignore][0] : undefined));
  const max = wall ? frame.length - width : Infinity;
  if (max < -EPS) return null;
  const clampTo = (x: number) => Math.min(max, Math.max(0, x));
  const free = (x: number) => taken.every(([a, b]) => !spansOverlap(a, b, x, x + width));
  const candidates = [clampTo(desired), ...taken.flatMap(([a, b]) => [clampTo(b), clampTo(a - width)])].filter(free);
  if (!candidates.length) return null;
  return candidates.reduce((best, x) => (Math.abs(x - desired) < Math.abs(best - desired) ? x : best), candidates[0]);
}

export function insideQuad(p: Vec, q: Vec[]): boolean {
  let sign = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i];
    const b = q[(i + 1) % q.length];
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(c) < 1e-9) continue;
    const s = Math.sign(c);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}
