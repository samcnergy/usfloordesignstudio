"use client";

// The kitchen in 3D, as a line drawing like the ones from 2020 Design (owner,
// 2026-11-10: "the US Floor Design Studio needs to produce designs like this").
//
// It is a parallel (axonometric) view: the room is turned about the floor and
// tilted toward the viewer. Every piece is a solid; the solids are drawn from
// the farthest to the nearest, each face white with a dark outline, so nearer
// pieces hide what is behind them. Walls are drawn only where their inside
// faces the viewer, so the room is open toward you, as in a 2020 drawing.
//
// In a parallel view a flat face maps to the screen by an affine transform, so
// the front of every cabinet and appliance is the very drawing the front views
// use (CabinetFront), laid onto its face; burners and sink bowls are drawn on
// the top faces the same way.

import type { ReactNode } from "react";
import type { Catalog, DesignData, PlacedItem } from "@/lib/types";
import { liveOpenings } from "@/lib/types";
import { openingsOn, partitionFaces, pointOn, roomShape, runFrame, sinkHost, type RunFrame, type Vec } from "@/lib/geometry";
import { atTop, cabinetTop } from "@/lib/place";
import { CabinetFront } from "./CabinetFront";
import { BASE_TOP, OpeningFront, counterRuns, mergeSpans } from "./ElevationView";
import { BasinTop, ReadyVanityFront, ShowerFloor, ShowerFrontGlass, ShowerWallArt, TubTop, VanityTop } from "./FixtureArt";
import { vanitySpec } from "@/lib/ready-vanities";
import { BUILT_WALL, CURB_H, CURB_W, SEAT_HEIGHT, hasShower, isFreestandingTub, seatRect, showerFront, showerOf, showerSides, sinkCenter, sinkCenters, tiledWalls, tubFaucetAt, tubSpoutEnd } from "@/lib/bath";
import { FloorPattern } from "./FinishSymbols";
import { PaintDefs, counterPaint, finishPaint } from "./paint";

export interface Camera3D {
  /** Degrees: 0 looks straight at Wall A; positive turns the view to the right. */
  turn: number;
  /** Degrees the view looks down, 5 to 75. */
  tilt: number;
  /** A line drawing (the 2020 look) or the cabinets in their colors. */
  look: "line" | "color";
}

export const DEFAULT_CAMERA: Camera3D = { turn: 35, tilt: 30, look: "line" };

type V3 = { x: number; y: number; z: number };
interface Plane { o: V3; a: V3; b: V3 }
interface Face { pts: V3[]; fill: string; /** Only its detail is drawn, seen from either side. */ bare?: boolean; /** Which way it faces, for a face on its own; a solid works it out. */ out?: V3; detail?: { plane: Plane; node: ReactNode } }
interface Solid { key: string; faces: Face[]; after?: V3[][]; axes: Vec[]; /** What a sink is set into, by the start of its key: drawn after it. */ into?: string[] }

const sub = (p: V3, q: V3): V3 => ({ x: p.x - q.x, y: p.y - q.y, z: p.z - q.z });
const cross = (p: V3, q: V3): V3 => ({ x: p.y * q.z - p.z * q.y, y: p.z * q.x - p.x * q.z, z: p.x * q.y - p.y * q.x });
const dot = (p: V3, q: V3) => p.x * q.x + p.y * q.y + p.z * q.z;
const mean = (ps: V3[]): V3 => ({ x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length, z: ps.reduce((s, p) => s + p.z, 0) / ps.length });
const flat = (v: Vec, z = 0): V3 => ({ x: v.x, y: v.y, z });

function camera(c: Camera3D) {
  const a = (c.turn * Math.PI) / 180;
  const t = (Math.max(5, Math.min(75, c.tilt)) * Math.PI) / 180;
  const d = { x: Math.sin(a), y: -Math.cos(a) }; // looking along the floor
  const r = { x: Math.cos(a), y: Math.sin(a) }; // to the right on the screen
  const sp = Math.sin(t);
  const cp = Math.cos(t);
  const forward: V3 = { x: d.x * cp, y: d.y * cp, z: -sp };
  return {
    view: d,
    // linear, so it maps a plane's axes too
    proj: (p: V3) => ({ x: p.x * r.x + p.y * r.y, y: -(p.x * d.x + p.y * d.y) * sp - p.z * cp }),
    depth: (p: V3) => dot(p, forward),
    faces: (n: V3) => dot(n, forward) < 0,
  };
}

/** A box in a run's own terms: s along the run, t into the room, z up. */
function boxFaces(frame: RunFrame, s0: number, s1: number, t0: number, t1: number, z0: number, z1: number, fill: string): Face[] {
  const P = (s: number, t: number, z: number) => flat(pointOn(frame, s, t), z);
  return [
    { pts: [P(s0, t1, z0), P(s1, t1, z0), P(s1, t1, z1), P(s0, t1, z1)], fill }, // front
    { pts: [P(s0, t0, z0), P(s1, t0, z0), P(s1, t0, z1), P(s0, t0, z1)], fill }, // back
    { pts: [P(s0, t0, z0), P(s0, t1, z0), P(s0, t1, z1), P(s0, t0, z1)], fill }, // left end
    { pts: [P(s1, t0, z0), P(s1, t1, z0), P(s1, t1, z1), P(s1, t0, z1)], fill }, // right end
    { pts: [P(s0, t0, z1), P(s1, t0, z1), P(s1, t1, z1), P(s0, t1, z1)], fill }, // top
    { pts: [P(s0, t0, z0), P(s1, t0, z0), P(s1, t1, z0), P(s0, t1, z0)], fill }, // bottom
  ];
}

/** The plane of a run's face at depth t: local x is s along the run, local y is -z (as the front views draw). */
const frontPlane = (frame: RunFrame, t: number): Plane => ({ o: flat(pointOn(frame, 0, t)), a: flat(frame.u), b: { x: 0, y: 0, z: -1 } });
/** A level plane at height z: local x is s along the run, local y is t into the room. */
/** The floor itself, in room coordinates. */
const FLOOR_PLANE: Plane = { o: { x: 0, y: 0, z: 0 }, a: { x: 1, y: 0, z: 0 }, b: { x: 0, y: 1, z: 0 } };
const topPlane = (frame: RunFrame, z: number): Plane => ({ o: flat(pointOn(frame, 0, 0), z), a: flat(frame.u), b: flat(frame.n) });

/** An upright solid on any outline that bulges outward (a toilet bowl, a freestanding tub), `foot` narrower at the bottom. */
function prism(frame: RunFrame, pts: [number, number][], z0: number, z1: number, fill: string, foot = 1): Face[] {
  const cs = pts.reduce((n, p) => n + p[0], 0) / pts.length;
  const ct = pts.reduce((n, p) => n + p[1], 0) / pts.length;
  const top = pts.map(([s, t]) => flat(pointOn(frame, s, t), z1));
  const low = pts.map(([s, t]) => flat(pointOn(frame, cs + (s - cs) * foot, ct + (t - ct) * foot), z0));
  return [
    ...pts.map((_, i) => { const j = (i + 1) % pts.length; return { pts: [low[i], low[j], top[j], top[i]], fill }; }),
    { pts: top, fill },
  ];
}
const oval = (cs: number, ct: number, rs: number, rt: number, n = 12): [number, number][] =>
  Array.from({ length: n }, (_, i) => [cs + rs * Math.cos((2 * Math.PI * (i + 0.5)) / n), ct + rt * Math.sin((2 * Math.PI * (i + 0.5)) / n)]);

/** A bathroom fixture as solids. */
function fixtureSolids(design: DesignData, it: PlacedItem, frame: RunFrame, color: boolean): Solid[] {
  const axes = [frame.u, frame.n];
  const s0 = it.offset;
  const s1 = it.offset + it.width;
  const c = (s0 + s1) / 2;
  const D = it.depth;
  const white = color ? (it.tint ?? "#F6F6F4") : "#FFFFFF";
  const out: Solid[] = [];
  const put = (key: string, faces: Face[]) => out.push({ key: `${key}-${it.id}`, axes, faces });
  const at = (plane: Plane, node: ReactNode, x: number) => ({ plane, node: <g transform={`translate(${x} 0)`}>{node}</g> });

  if (it.style === "toilet") {
    const bowl = (D - 8.5) / 2;
    put("tank", boxFaces(frame, c - 9, c + 9, 0.5, 8, 16, it.height, white));
    put("foot", boxFaces(frame, c - 4.5, c + 4.5, 2, D - 6, 0, 10, white));
    put("bowl", prism(frame, oval(c, 8.5 + bowl, 7.5, bowl), 10, 16.5, white, 0.7));
    return out;
  }
  if (it.style === "sink") {
    const top = it.mountHeight + it.height + (sinkHost(design, it) ? 1.6 : 0);
    const f = boxFaces(frame, s0, s1, 0, D, sinkHost(design, it) ? top - 0.3 : it.mountHeight, top, white);
    f[4].detail = { plane: topPlane(frame, top), node: <BasinTop x={c} depth={D} w={0.3} /> };
    const host = sinkHost(design, it);
    out.push({ key: `sink-${it.id}`, axes, faces: f, into: host ? [`item-${host.id}`, `counter-${it.run}-`] : undefined, after: [[flat(pointOn(frame, c, 2), top), flat(pointOn(frame, c, 2), top + 6), flat(pointOn(frame, c, 7), top + 6), flat(pointOn(frame, c, 7), top + 5)]] });
    return out;
  }
  if (it.style === "pedestal_sink") {
    put("column", boxFaces(frame, c - 3.5, c + 3.5, 2, 9, 0, it.height - 6, white));
    const f = boxFaces(frame, s0, s1, 0, D, it.height - 6, it.height, white);
    f[4].detail = { plane: topPlane(frame, it.height), node: <BasinTop x={c} depth={D} w={0.3} /> };
    put("basin", f);
    return out;
  }
  if (it.style === "mirror") {
    const f = boxFaces(frame, s0, s1, 0, D, it.mountHeight, it.mountHeight + it.height, color ? "#DDE8EC" : "#FFFFFF");
    f[0].detail = { plane: frontPlane(frame, D), node: <rect x={s0 + 1.5} y={-(it.mountHeight + it.height - 1.5)} width={it.width - 3} height={it.height - 3} fill="none" stroke={LINE} strokeWidth={0.2} /> };
    // seen from the room only: on a wall turned away from us, the wall is not drawn and neither is this
    put("mirror", [{ ...f[0], out: flat(frame.n) }]);
    return out;
  }
  const sp = showerOf(it);
  if (it.style === "bathtub") {
    const free = isFreestandingTub(it);
    if (free) {
      put("tub", prism(frame, oval(c, D / 2, it.width / 2, D / 2, 20), 0, it.height, white, 0.8));
      const f = out[0].faces;
      f[f.length - 1].detail = { plane: topPlane(frame, it.height), node: <ellipse cx={c} cy={D / 2} rx={it.width / 2 - 2.5} ry={D / 2 - 2.5} fill="none" stroke={LINE} strokeWidth={0.3} /> };
    } else {
      const f = boxFaces(frame, s0, s1, 0, D, 0, it.height, white);
      f[4].detail = { plane: topPlane(frame, it.height), node: <TubTop x={s0} y={0} w={it.width} d={D} drain={it.shower?.plumbing === "right" ? "right" : "left"} free={false} /> };
      put("tub", f);
    }
  }
  const fc = tubFaucetAt(it);
  if (fc) {
    const z0 = fc.mount === "floor" ? 0 : it.height;
    const top = fc.mount === "floor" ? it.height + 12 : it.height + 6;
    const steel = color ? "#A9ADB0" : "#FFFFFF";
    put("faucet", boxFaces(frame, fc.s - 0.8, fc.s + 0.8, fc.t - 0.8, fc.t + 0.8, z0, top, steel));
    // the spout on a line of its own, so it can run at an angle
    const from = pointOn(frame, fc.s, fc.t);
    const end = tubSpoutEnd(it, fc);
    const to = pointOn(frame, end.s, end.t);
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const u = { x: (to.x - from.x) / len, y: (to.y - from.y) / len };
    const line: RunFrame = { ...frame, origin: from, u, n: { x: -u.y, y: u.x } };
    out.push({ key: `spout-${it.id}`, axes: [line.u, line.n], faces: boxFaces(line, 0, len, -0.8, 0.8, top, top + 1.4, steel) });
  }
  if (!hasShower(it)) return out;

  // the tiled walls, a skin over the room's own walls, or the wall built for the shower
  const sides = showerSides(design, it);
  const base = it.style === "bathtub" ? it.height : 0;
  const tile = color ? (design.finishes?.uses.shower_walls?.hex ?? "#F1EFEA") : "#FFFFFF";
  const wallArt = (wall: "back" | "left" | "right") => <ShowerWallArt design={design} item={it} wall={wall} Y={(z) => -z} fill={tile} />;
  for (const w of tiledWalls(design, it)) {
    if (w.wall === "back") {
      const f = boxFaces(frame, s0, s1, 0, 0.4, base, w.z1, tile);
      f[0].detail = at(frontPlane(frame, 0.4), wallArt("back"), s0);
      put("tile-back", [{ ...f[0], out: flat(frame.n) }]);
      continue;
    }
    const left = w.wall === "left";
    const thick = sides[w.wall] === "wall" ? BUILT_WALL : 0.4;
    const f = boxFaces(frame, left ? s0 : s1 - thick, left ? s0 + thick : s1, 0.4, D, base, w.z1, tile);
    // facing the left wall, its left end is at the front of the shower
    const s = left ? s0 + thick : s1 - thick;
    const plane: Plane = left
      ? { o: flat(pointOn(frame, s, D)), a: { x: -frame.n.x, y: -frame.n.y, z: 0 }, b: { x: 0, y: 0, z: -1 } }
      : { o: flat(pointOn(frame, s, 0)), a: flat(frame.n), b: { x: 0, y: 0, z: -1 } };
    f[left ? 3 : 2].detail = { plane, node: wallArt(w.wall) };
    // tile on a wall of the room is only its face; a wall built for the shower is solid
    put(`tile-${w.wall}`, sides[w.wall] === "room" ? [{ ...f[left ? 3 : 2], out: flat({ x: frame.u.x * (left ? 1 : -1), y: frame.u.y * (left ? 1 : -1) }) }] : f);
  }
  const gt = it.style === "shower" ? D - CURB_W / 2 : D - 2;
  if (it.style === "shower") {
    const front = D - (sp.curb ? CURB_W : 0);
    const f = boxFaces(frame, s0 + 0.5, s1 - 0.5, 0.5, front, 0, 0.5, tile);
    f[4].detail = at(topPlane(frame, 0.5), <ShowerFloor design={design} item={{ ...it, shower: { ...sp, seat: "none", curb: sp.curb } }} />, s0);
    put("floor", f);
    if (sp.curb) put("curb", boxFaces(frame, s0, s1, front, D, 0, CURB_H, tile));
    const seat = seatRect(design, it);
    if (seat) put("seat", boxFaces(frame, s0 + Math.max(0.5, seat.s0), s0 + Math.min(it.width - 0.5, seat.s1), 0.5, seat.t1, 0.5, SEAT_HEIGHT, tile));
  }
  // glass: outlines only, so the shower shows through it
  const glass = color ? "rgba(190,214,222,0.28)" : "none";
  const z0 = it.style === "bathtub" ? it.height : sp.curb ? CURB_H : 0.5;
  const z1 = it.style === "bathtub" ? 78 : it.height;
  if (sides.left === "glass") put("glass-l", boxFaces(frame, s0, s0 + 0.4, 0.5, gt - 0.3, z0, z1, glass));
  if (sides.right === "glass") put("glass-r", boxFaces(frame, s1 - 0.4, s1, 0.5, gt - 0.3, z0, z1, glass));
  const fr = showerFront(design, it);
  const f = boxFaces(frame, s0 + fr.s0, s0 + fr.s1, gt - 0.2, gt + 0.2, z0, z1, "none");
  f[0].detail = at(frontPlane(frame, gt + 0.2), <g fillOpacity={1}>{color && sp.entry !== "curtain" && <rect x={sp.entry === "open" && fr.fixed ? fr.fixed[0] : fr.s0} y={-z1} width={sp.entry === "open" ? (fr.fixed ? fr.fixed[1] - fr.fixed[0] : 0) : fr.s1 - fr.s0} height={z1 - z0} fill={glass} />}<ShowerFrontGlass design={design} item={it} Y={(z) => -z} /></g>, s0);
  out.push({ key: `glass-f-${it.id}`, axes, faces: [{ ...f[0], bare: true }] });
  return out;
}

const LINE = "#1A1D1F";
const SW = 0.3;

function RangeTop({ it }: { it: PlacedItem }) {
  const cols = it.width >= 42 ? 3 : 2;
  const rows = 2;
  const cw = (it.width - 4) / cols;
  const rh = (it.depth - 6) / rows;
  const els: ReactNode[] = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const cx = it.offset + 2 + cw * (c + 0.5);
      const cy = 4 + rh * (r + 0.5);
      const g = Math.min(cw, rh) * 0.42;
      els.push(<rect key={`g${c}${r}`} x={cx - g} y={cy - g} width={g * 2} height={g * 2} fill="none" stroke={LINE} strokeWidth={0.25} />);
      els.push(<circle key={`b${c}${r}`} cx={cx} cy={cy} r={g * 0.45} fill="none" stroke={LINE} strokeWidth={0.25} />);
      els.push(<line key={`h${c}${r}`} x1={cx - g} x2={cx + g} y1={cy} y2={cy} stroke={LINE} strokeWidth={0.2} />);
      els.push(<line key={`v${c}${r}`} x1={cx} x2={cx} y1={cy - g} y2={cy + g} stroke={LINE} strokeWidth={0.2} />);
    }
  }
  // the back guard
  els.push(<rect key="guard" x={it.offset + 0.5} y={0.5} width={it.width - 1} height={2.5} fill="none" stroke={LINE} strokeWidth={0.25} />);
  return <g>{els}</g>;
}

function SinkTop({ it, depth }: { it: PlacedItem; depth: number }) {
  const s0 = it.offset + 3;
  const s1 = it.offset + it.width - 3;
  const t0 = 4;
  const t1 = Math.max(t0 + 8, depth - 4);
  const two = it.width >= 33;
  const mid = (s0 + s1) / 2;
  return (
    <g fill="none" stroke={LINE} strokeWidth={0.3}>
      <rect x={s0} y={t0} width={s1 - s0} height={t1 - t0} />
      {two ? (
        <>
          <rect x={s0 + 1} y={t0 + 1} width={mid - s0 - 1.5} height={t1 - t0 - 2} />
          <rect x={mid + 0.5} y={t0 + 1} width={s1 - mid - 1.5} height={t1 - t0 - 2} />
          <circle cx={(s0 + mid) / 2} cy={(t0 + t1) / 2 + 2} r={1.2} />
          <circle cx={(mid + s1) / 2} cy={(t0 + t1) / 2 + 2} r={1.2} />
        </>
      ) : (
        <>
          <rect x={s0 + 1} y={t0 + 1} width={s1 - s0 - 2} height={t1 - t0 - 2} />
          <circle cx={mid} cy={(t0 + t1) / 2 + 2} r={1.2} />
        </>
      )}
    </g>
  );
}

/** Everything in the design as solids, in room coordinates (inches). */
function solids(design: DesignData, catalog: Catalog, look: Camera3D["look"], faces: (n: V3) => boolean): { walls: Solid[]; parts: Solid[] } {
  const color = look === "color";
  const room = design.room;
  const shape = roomShape(room);
  const walls: Solid[] = [];
  const parts: Solid[] = [];

  // Walls: only those whose inside faces the viewer, so the room opens toward you.
  for (const w of shape.walls) {
    if (w.open || !faces(flat(w.n))) continue;
    const t = room.wallThickness;
    const f = boxFaces(w, 0, w.length, -t, 0, 0, room.ceiling, color ? "#FBFAF7" : "#FFFFFF");
    const openings = liveOpenings(design).filter((o) => o.wall === w.id);
    f[0].detail = { plane: frontPlane(w, 0), node: <g>{openings.map((op) => <OpeningFront key={op.id} op={op} Y={(z) => -z} />)}</g> };
    walls.push({ key: `wall-${w.id}`, axes: [w.u, w.n], faces: f });
  }

  // the floor and the walls in the colors picked for them
  const uses = color ? design.finishes?.uses : undefined;
  if (uses?.floor?.hex) walls.unshift({ key: "floor", axes: [], faces: [{ pts: shape.inner.map((p) => flat(p)), fill: uses.floor.hex, out: { x: 0, y: 0, z: 1 }, detail: { plane: FLOOR_PLANE, node: <FloorPattern design={design} entry={uses.floor} clipId="floor-clip-3d" /> } }] });
  const wallHex = uses?.walls?.hex ?? (color ? "#FBFAF7" : "#FFFFFF");
  for (const s of walls) if (s.key.startsWith("wall-")) s.faces[0].fill = wallHex;

  // Walls inside the room: solid from both sides, open at their doors and windows.
  for (const p of design.partitions ?? []) {
    const [a] = partitionFaces(design, p);
    const t = p.thickness;
    const put = (key: string, s0: number, s1: number, z0: number, z1: number) => {
      if (s1 - s0 > 0.05 && z1 - z0 > 0.05) parts.push({ key: `in-${p.id}-${key}`, axes: [a.u, a.n], faces: boxFaces(a, s0, s1, -t, 0, z0, z1, wallHex) });
    };
    let s = 0;
    openingsOn(design, a.id).sort((x, y) => x.offset - y.offset).forEach((op, i) => {
      put(`w${i}`, s, op.offset, 0, room.ceiling);
      const sill = op.type === "window" ? op.sill : 0;
      put(`s${i}`, op.offset, op.offset + op.width, 0, sill);
      put(`h${i}`, op.offset, op.offset + op.width, sill + op.height, room.ceiling);
      s = Math.max(s, op.offset + op.width);
    });
    put("end", s, a.length, 0, room.ceiling);
  }

  const runIds = new Set(design.items.map((i) => i.run));
  for (const run of runIds) {
    const frame = runFrame(design, run);
    if (!frame) continue;
    const items = design.items.filter((i) => i.run === run);

    for (const it of items) {
      const paint = finishPaint(catalog, design, it);
      const fill = color ? paint.color : "#FFFFFF";
      if (it.style === "ready_vanity") {
        // the case, with its doors, drawers and top edge on the front, and its sinks on the top
        const z = it.mountHeight + it.height;
        const topHex = color ? vanitySpec(it.productId).topHex : "#FFFFFF";
        const f = boxFaces(frame, it.offset, it.offset + it.width, 0, it.depth, it.mountHeight, z, fill);
        f[0].detail = { plane: frontPlane(frame, it.depth), node: <ReadyVanityFront item={it} fill={fill} ink={color ? paint.ink : LINE} Y={(h) => -h} faucets={false} /> };
        f[4] = { ...f[4], fill: topHex, detail: { plane: topPlane(frame, z), node: <VanityTop item={it} w={0.3} /> } };
        const after = sinkCenters(it).map((c) => [flat(pointOn(frame, c, 2.5), z), flat(pointOn(frame, c, 2.5), z + 6), flat(pointOn(frame, c, 7), z + 6), flat(pointOn(frame, c, 7), z + 5)]);
        parts.push({ key: `item-${it.id}`, axes: [frame.u, frame.n], faces: f, after });
        continue;
      }
      if (it.category === "fixture") {
        parts.push(...fixtureSolids(design, it, frame, color));
        continue;
      }
      const z0 = it.mountHeight;
      const s0 = it.offset;
      const s1 = it.offset + it.width;
      if (it.style === "hood") {
        // a canopy that narrows to a chimney, as a hood is
        const canopy = Math.min(10, it.height * 0.45);
        const cw = Math.max(it.width * 0.38, 10);
        const cx = s0 + it.width / 2;
        const P = (s: number, t: number, z: number) => flat(pointOn(frame, s, t), z);
        const zc = z0 + canopy;
        const td = Math.min(it.depth, 20);
        const tc = td * 0.6;
        const a0 = cx - cw / 2 - 1;
        const a1 = cx + cw / 2 + 1;
        const steel = color ? "#C9CCCE" : "#FFFFFF";
        parts.push({
          key: `hood-${it.id}`, axes: [frame.u, frame.n],
          faces: [
            { pts: [P(s0, td, z0), P(s1, td, z0), P(a1, tc, zc), P(a0, tc, zc)], fill: steel },
            { pts: [P(s0, 0, z0), P(s0, td, z0), P(a0, tc, zc), P(a0, 0, zc)], fill: steel },
            { pts: [P(s1, 0, z0), P(a1, 0, zc), P(a1, tc, zc), P(s1, td, z0)], fill: steel },
            { pts: [P(s0, 0, z0), P(s1, 0, z0), P(s1, td, z0), P(s0, td, z0)], fill: steel },
            { pts: [P(a0, 0, zc), P(a1, 0, zc), P(a1, tc, zc), P(a0, tc, zc)], fill: steel },
          ],
        });
        parts.push({ key: `chimney-${it.id}`, axes: [frame.u, frame.n], faces: boxFaces(frame, cx - cw / 2, cx + cw / 2, 0, tc - 1, zc, z0 + it.height, steel) });
        continue;
      }
      const f = boxFaces(frame, s0, s1, 0, it.depth, z0, z0 + it.height, fill);
      f[0].detail = { plane: frontPlane(frame, it.depth), node: <CabinetFront item={it} paint={color ? paint : { ...paint, fill: "#FFFFFF" }} Y={(z) => -z} swing={false} /> };
      if (it.style === "range") f[4].detail = { plane: topPlane(frame, z0 + it.height), node: <RangeTop it={it} /> };
      parts.push({ key: `item-${it.id}`, axes: [frame.u, frame.n], faces: f });
    }

    // Countertops: one slab over each row of base cabinets, an inch past their fronts.
    const top = catalog.countertops.find((c) => c.id === design.countertopId);
    const thick = top?.thickness ?? 1.5;
    const counter = color ? counterPaint(catalog, design).color : "#FFFFFF";
    counterRuns(items).forEach(([a, b], i) => {
      const under = items.filter((it) => it.mountHeight === 0 && it.offset < b && it.offset + it.width > a);
      const depth = Math.max(...under.map((it) => it.depth)) + 1;
      const z = BASE_TOP + thick;
      const f = boxFaces(frame, a, b, 0, depth, BASE_TOP, z, counter);
      const sinks = under.filter((it) => it.style !== "pedestal_sink" && sinkCenter(it) !== null);
      if (sinks.length) f[4].detail = { plane: topPlane(frame, z), node: <g>{sinks.map((s) => s.category === "vanity" ? <BasinTop key={s.id} x={sinkCenter(s)!} depth={depth} w={0.3} /> : <SinkTop key={s.id} it={s} depth={depth} />)}</g> };
      // the faucet behind each sink: up, over and down
      const after = sinks.map((s) => {
        const c = sinkCenter(s)!;
        if (s.category === "vanity") return [flat(pointOn(frame, c, 2.5), z), flat(pointOn(frame, c, 2.5), z + 6), flat(pointOn(frame, c, 7), z + 6), flat(pointOn(frame, c, 7), z + 5)];
        return [flat(pointOn(frame, c, 2), z), flat(pointOn(frame, c, 2), z + 13), flat(pointOn(frame, c, 7), z + 13), flat(pointOn(frame, c, 8), z + 9)];
      });
      parts.push({ key: `counter-${run}-${i}`, axes: [frame.u, frame.n], faces: f, after });
    });

    // Crown molding on the wall cabinets that run to the top.
    const crown = Math.max(0, design.crown ?? 0);
    if (crown > 0 && frame.kind === "wall") {
      const ct = cabinetTop(design);
      const crowned = items.filter((i) => atTop(design, i, ct));
      const fill = color && crowned[0] ? finishPaint(catalog, design, crowned[0]).color : "#FFFFFF";
      mergeSpans(crowned).forEach(([a, b], i) => {
        const depth = Math.max(...crowned.filter((it) => it.offset < b && it.offset + it.width > a).map((it) => it.depth)) + 1.5;
        parts.push({ key: `crown-${run}-${i}`, axes: [frame.u, frame.n], faces: boxFaces(frame, a, b, 0, depth, ct, ct + crown, fill) });
      });
    }
  }
  return { walls, parts };
}

/**
 * The order to draw the pieces in, farthest first. A piece resting on another
 * (a countertop on its cabinets, a crown on the wall cabinets) always comes
 * after it, since the view looks down. Two pieces side by side on the floor
 * are ordered by the line that separates them: the one beyond it is farther.
 * Only pieces that overlap on the screen are compared; the rest keep their
 * order by distance.
 */
function drawOrder(parts: Solid[], c: ReturnType<typeof camera>, view: Vec): Solid[] {
  const info = parts.map((s) => {
    const all = s.faces.flatMap((f) => f.pts);
    const scr = all.map(c.proj);
    return {
      s, all,
      depth: c.depth(mean(all)),
      z0: Math.min(...all.map((p) => p.z)), z1: Math.max(...all.map((p) => p.z)),
      sx0: Math.min(...scr.map((p) => p.x)), sx1: Math.max(...scr.map((p) => p.x)),
      sy0: Math.min(...scr.map((p) => p.y)), sy1: Math.max(...scr.map((p) => p.y)),
    };
  });
  type Info = (typeof info)[number];
  const span = (a: Info, k: Vec): [number, number] => {
    const v = a.all.map((p) => p.x * k.x + p.y * k.y);
    return [Math.min(...v), Math.max(...v)];
  };
  const EPS = 0.05;
  /** -1: a is drawn first; 1: b is drawn first; 0: no rule between them. */
  const rule = (a: Info, b: Info): number => {
    if (a.sx1 <= b.sx0 || b.sx1 <= a.sx0 || a.sy1 <= b.sy0 || b.sy1 <= a.sy0) return 0;
    const axes = [...a.s.axes, ...b.s.axes];
    let separated: number = 0;
    for (const k of axes) {
      const [a0, a1] = span(a, k);
      const [b0, b1] = span(b, k);
      const along = k.x * view.x + k.y * view.y;
      if (Math.abs(along) < 1e-6) continue;
      // b lies beyond a along k: when k points away from the viewer b is farther, so b is drawn first
      if (a1 <= b0 + EPS) separated = along > 0 ? 1 : -1;
      else if (b1 <= a0 + EPS) separated = along > 0 ? -1 : 1;
      if (separated) return separated;
    }
    if (b.s.into?.some((k) => a.s.key.startsWith(k))) return -1;
    if (a.s.into?.some((k) => b.s.key.startsWith(k))) return 1;
    // over one another: the lower piece first
    if (a.z1 <= b.z0 + EPS) return -1;
    if (b.z1 <= a.z0 + EPS) return 1;
    // a piece that runs a little into a wall inside the room stands on the side of it most of the piece is on
    if (a.s.key.startsWith("in-") || b.s.key.startsWith("in-")) {
      let least = Infinity;
      for (const k of (a.s.key.startsWith("in-") ? a : b).s.axes) {
        const [a0, a1] = span(a, k);
        const [b0, b1] = span(b, k);
        const along = k.x * view.x + k.y * view.y;
        if (Math.abs(along) < 1e-6) continue;
        for (const [into, side] of [[a1 - b0, along > 0 ? 1 : -1], [b1 - a0, along > 0 ? -1 : 1]]) {
          if (into < least) { least = into; separated = side; }
        }
      }
      return separated;
    }
    return 0;
  };
  // Draw the farthest piece that nothing still waiting has to come before.
  const left = [...info].sort((a, b) => b.depth - a.depth);
  const out: Solid[] = [];
  while (left.length) {
    let pick = left.findIndex((a) => !left.some((b) => b !== a && rule(b, a) === -1));
    if (pick < 0) pick = 0; // a loop: fall back to distance
    out.push(left[pick].s);
    left.splice(pick, 1);
  }
  return out;
}

export function View3D({ design, catalog, cam, className }: { design: DesignData; catalog: Catalog; cam: Camera3D; className?: string }) {
  const c = camera(cam);
  const { walls, parts } = solids(design, catalog, cam.look, c.faces);
  const order = [...walls, ...drawOrder(parts, c, c.view)];

  // fit the drawing
  const all = order.flatMap((s) => s.faces.flatMap((f) => f.pts)).map(c.proj);
  if (!all.length) {
    return (
      <svg className={className} viewBox="0 0 100 40" xmlns="http://www.w3.org/2000/svg">
        <text x={50} y={20} fontSize={4} textAnchor="middle" fill="#6A6D70">Add walls or cabinets to see the 3D view.</text>
      </svg>
    );
  }
  const x0 = Math.min(...all.map((p) => p.x));
  const x1 = Math.max(...all.map((p) => p.x));
  const y0 = Math.min(...all.map((p) => p.y));
  const y1 = Math.max(...all.map((p) => p.y));
  const m = Math.max(x1 - x0, y1 - y0) * 0.04;

  const pts = (ps: V3[]) => ps.map(c.proj).map((p) => `${p.x},${p.y}`).join(" ");
  const matrix = (pl: Plane) => {
    const o = c.proj(pl.o);
    const a = c.proj(pl.a);
    const b = c.proj(pl.b);
    return `matrix(${a.x} ${a.y} ${b.x} ${b.y} ${o.x} ${o.y})`;
  };

  return (
    <svg
      className={`${className ?? ""}${cam.look === "line" ? " lineart" : ""}`}
      viewBox={`${x0 - m} ${y0 - m} ${x1 - x0 + 2 * m} ${y1 - y0 + 2 * m}`}
      xmlns="http://www.w3.org/2000/svg"
      fontFamily="'Source Sans 3', Helvetica, Arial, sans-serif"
      strokeLinejoin="round"
    >
      <PaintDefs catalog={catalog} />
      {order.map((s) => (
        <g key={s.key}>
          {s.faces.map((f, i) => {
            const centre = mean(s.faces.flatMap((g) => g.pts));
            const n0 = cross(sub(f.pts[1], f.pts[0]), sub(f.pts[2], f.pts[0]));
            const n = f.out ? f.out : dot(n0, sub(mean(f.pts), centre)) < 0 ? { x: -n0.x, y: -n0.y, z: -n0.z } : n0;
            if (f.bare) return f.detail ? <g key={i} transform={matrix(f.detail.plane)}>{f.detail.node}</g> : null;
            if (!c.faces(n)) return null;
            return (
              <g key={i}>
                <polygon points={pts(f.pts)} fill={f.fill} stroke={LINE} strokeWidth={SW} />
                {f.detail && <g transform={matrix(f.detail.plane)}>{f.detail.node}</g>}
              </g>
            );
          })}
          {s.after?.map((line, i) => <polyline key={`a${i}`} points={pts(line)} fill="none" stroke={LINE} strokeWidth={0.9} />)}
        </g>
      ))}
    </svg>
  );
}
