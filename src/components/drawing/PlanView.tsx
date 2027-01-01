"use client";

// Top view of the room: walls, doors, windows, islands and every placed piece.
// On screen, wall-hung pieces are drawn dashed over the floor pieces, which is
// easiest to work with. The printed plan follows the K&B drawing standards
// (src/lib/plan.ts): cut at the ceiling, base cabinets hidden under an object
// line countertop, wall and tall cabinets solid, appliance doors open, and
// three dimension strings with centerlines.

import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { DesignData, Island, Opening, PlacedItem, PlanNote } from "@/lib/types";
import { liveOpenings } from "@/lib/types";
import { allFrames, insideQuad, insideRoom, openingsOn, partitionQuad, islandDepth, islandFrame, islandRect, itemCenter, itemLabel, itemRect, itemQuad, pointOn, pointsAttr, roomShape, runQuad, type RunFrame, type Vec } from "@/lib/geometry";
import { fmtFtIn, fmtIn } from "@/lib/units";
import { DimAligned, DimChain } from "./dims";
import { MepLayer } from "./MepSymbols";
import { NotesLayer } from "./NotesLayer";
import { clearAcross } from "@/lib/free";
import { BacksplashTags, FinishCross, FloorPattern } from "./FinishSymbols";
import type { FinishData, FinishUse } from "@/lib/finishes";
import { blockingSpans } from "@/lib/demo";
import { counterLayout, counterRuns, rangeOpenings, sinkCuts } from "@/lib/countertop";
import { soffitQuad, soffitsOf } from "@/lib/soffit";
import type { SinkSpec } from "@/lib/finishes";
import { MEP_KINDS, type MepItem } from "@/lib/mep";
import { BASE_TOP, COUNTER_STYLES, CENTERLINE_STYLES, OVERHANG, applianceDoors, doorReach, centerlines, counterOutlines, openingStops, planLine, planTiers } from "@/lib/plan";
import { FixturePlan } from "./FixtureArt";
import { sinkCenter, sinkCenters, tubFaucetAt } from "@/lib/bath";
import { vanitySpec } from "@/lib/ready-vanities";
import { centerOf } from "@/lib/plan";
import type { DrawTarget, ViewProps } from "./ElevationView";
import { PROBLEM, PaintDefs, SELECT, finishPaint, inkOn, monoPaint } from "./paint";

function OpeningPlan({ op, frame, t, solid }: { op: Opening; frame: RunFrame; t: number; solid?: boolean }) {
  const s0 = op.offset;
  const s1 = op.offset + op.width;
  const cut = pointsAttr(runQuad(frame, s0, s1, -t, 0));
  const elems = [<polygon key="cut" points={cut} fill="#FFFFFF" />];
  if (op.type === "window") {
    const a = pointOn(frame, s0, -t / 2);
    const b = pointOn(frame, s1, -t / 2);
    elems.push(
      <polygon key="frame" points={cut} fill="none" stroke="#3A3D40" strokeWidth={0.35} />,
      <line key="glass" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#3A3D40" strokeWidth={0.35} />,
    );
  } else if (op.type === "door") {
    const hingeS = op.hinge === "left" ? s0 : s1;
    const otherS = op.hinge === "left" ? s1 : s0;
    const p = pointOn(frame, hingeS, 0);
    const leaf = pointOn(frame, hingeS, op.width);
    const jamb = pointOn(frame, otherS, 0);
    const ax = leaf.x - p.x;
    const ay = leaf.y - p.y;
    const bx = jamb.x - p.x;
    const by = jamb.y - p.y;
    const sweep = ax * by - ay * bx > 0 ? 1 : 0;
    elems.push(
      <line key="leaf" x1={p.x} y1={p.y} x2={leaf.x} y2={leaf.y} stroke="#1A1D1F" strokeWidth={0.6} />,
      <path key="arc" d={`M ${leaf.x} ${leaf.y} A ${op.width} ${op.width} 0 0 ${sweep} ${jamb.x} ${jamb.y}`} fill="none" stroke="#1A1D1F" strokeWidth={solid ? 0.35 : 0.3} strokeDasharray={solid ? undefined : "1.5 1"} />,
    );
  }
  if (solid && op.type !== "opening") {
    // door and window casing on the room side, each side of the opening (K&B drawing standards)
    elems.push(
      <polygon key="cas0" points={pointsAttr(runQuad(frame, s0 - 2.5, s0, 0, 0.75))} fill="#FFFFFF" stroke="#1A1D1F" strokeWidth={0.25} />,
      <polygon key="cas1" points={pointsAttr(runQuad(frame, s1, s1 + 2.5, 0, 0.75))} fill="#FFFFFF" stroke="#1A1D1F" strokeWidth={0.25} />,
    );
  }
  return <g>{elems}</g>;
}

/** Grip behind a free standing run: drag it to turn the run to any angle. */
function TurnHandle({ design, run, fs, onDown, live }: { design: DesignData; run: Island; fs: number; onDown: (e: ReactPointerEvent<SVGElement>) => void; live: boolean }) {
  const frame = islandFrame(design, run);
  const depth = islandDepth(design, run.id);
  const from = pointOn(frame, frame.length / 2, depth / 2);
  const grip = pointOn(frame, frame.length / 2, -(depth / 2 + fs * 2.6));
  return (
    <g onPointerDown={onDown} style={{ cursor: live ? "grab" : undefined }}>
      <line x1={from.x} y1={from.y} x2={grip.x} y2={grip.y} stroke={SELECT} strokeWidth={0.4} strokeDasharray="1.5 1" />
      <circle cx={grip.x} cy={grip.y} r={fs * 1.15} fill="#FFFFFF" stroke={SELECT} strokeWidth={0.7} />
      <text x={grip.x} y={grip.y + fs * 0.42} fontSize={fs * 1.2} textAnchor="middle" fill={SELECT} style={{ pointerEvents: "none" }}>
        {"↻"}
      </text>
    </g>
  );
}

/** Counter spans along a wall, merged: where each work surface starts and stops. */
function counterSpans(design: DesignData, run: string): [number, number][] {
  const s = design.items.filter((i) => i.run === run && i.mountHeight === 0 && COUNTER_STYLES.has(i.style) && Math.abs(i.height - BASE_TOP) < 0.01)
    .map((i) => [i.offset, i.offset + i.width] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const x of s) {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1] + 0.1) last[1] = Math.max(last[1], x[1]);
    else out.push([...x]);
  }
  return out;
}

/** The walls that carry the light positions on the MEP plan: the top one and the left one. */
function lightWalls(design: DesignData): string[] {
  const walls = roomShape(design.room).walls.filter((w) => !w.open);
  const top = walls.filter((w) => w.u.x > 0.9).sort((a, b) => a.origin.y - b.origin.y)[0];
  const left = walls.filter((w) => w.u.y < -0.9).sort((a, b) => a.origin.x - b.origin.x)[0];
  return [top?.id, left?.id].filter((x): x is string => !!x);
}

/** Where each ceiling light falls along a wall, for its dimension string (only on the top and left walls). */
export function mepLightStops(design: DesignData, items: MepItem[], w: RunFrame): number[] {
  if (!lightWalls(design).includes(w.id)) return [];
  const out = new Set<number>();
  for (const m of items) {
    if (MEP_KINDS[m.kind].group !== "lighting" || MEP_KINDS[m.kind].mount !== "ceiling") continue;
    const s = (m.x - w.origin.x) * w.u.x + (m.y - w.origin.y) * w.u.y;
    if (s > 0.5 && s < w.length - 0.5) out.add(Math.round(s * 2) / 2);
  }
  return [...out].sort((a, b) => a - b);
}

function mepTiers(design: DesignData, items: MepItem[]): number {
  let most = 1;
  for (const w of roomShape(design.room).walls) {
    if (w.open) continue;
    most = Math.max(most, 1 + (centerlines(design, w.id).length ? 1 : 0) + (mepLightStops(design, items, w).length ? 1 : 0));
  }
  return most;
}

/** The top view's drawing frame in real inches, with room around the walls for dimensions and tags. */
export function planBox(design: DesignData, fs?: number, tiers?: number): { x: number; y: number; width: number; height: number; fs: number } {
  const B = roomShape(design.room).bounds;
  const f = fs ?? Math.max(3, Math.min(6, Math.max(B.x1 - B.x0, B.y1 - B.y0) / 38));
  // the printed plan keeps room for three dimension strings and the centerline symbols outside the walls
  const M = fs === undefined ? f * 6 : (design.room.wallThickness ?? 4.5) + f * (1.4 * (tiers ?? planTiers(design)) + 1.4);
  return { x: B.x0 - M, y: B.y0 - M, width: B.x1 - B.x0 + 2 * M, height: B.y1 - B.y0 + 2 * M, fs: f };
}

/** The same frame for the screen at a set scale, with lettering that stays readable (about 11 pixels). */
function screenBox(design: DesignData, k: number) {
  const B = roomShape(design.room).bounds;
  const f = (11 / 96) * k;
  const M = f * 6;
  return { x: B.x0 - M, y: B.y0 - M, width: B.x1 - B.x0 + 2 * M, height: B.y1 - B.y0 + 2 * M, fs: f };
}

/** Elevation markers for the printed plan: which wall each looks at and its number (north wall first, clockwise). */
export type ElevationMark = { wallId: string; n: number; sheet?: string };

export function PlanView({ design, catalog, selectedId, selectedIds, problemIds, onTargetDown, onBackgroundDown, className, selectedRun, box, print, marks, room, mep, finish, demo, counter, cut, soffit, notes, overlay, toScale, zoom = 1 }: ViewProps & {
  /** The notes and measurements on the plan. */
  notes?: PlanNote[];
  /** Drawn over everything: the pencil. */
  overlay?: ReactNode;
  /** On screen, draw at this scale (real inches per inch, 48 for 1/4" to the foot) instead of filling the space. */
  toScale?: number;
  /** Magnifies the scaled drawing as a whole, like a page on screen; its scale does not change. */
  zoom?: number;
  selectedRun?: string | null; box?: { x0: number; y0: number; x1: number; y1: number } | null;
  /** On the printed plan: the elevation markers and the room's name and ceiling height. */
  marks?: ElevationMark[]; room?: { name: string; ceiling: string };
  /**
   * The electrical, lighting and plumbing plan: walls in outline, cabinets in light gray behind the
   * symbols (K&B drawing standards, Chapter 11). With `onDown`, the symbols can be picked and dragged.
   */
  mep?: { items: MepItem[]; selectedId?: string | null; onDown?: (e: ReactPointerEvent<SVGElement>, id: string) => void };
  /** The finish plan: no codes or fixture dimensions, the floor pattern, the finish symbol and the countertop extents. */
  finish?: { data: FinishData; keys: Partial<Record<FinishUse, string>>; counterThick: number };
  /** The demolition and construction plan: wall status, new openings with their keys, wall blocking; no cabinets. */
  demo?: { keys: Map<string, string> };
  /** The countertop plan: work surfaces, sink cutouts and faucet holes, range openings; cabinets very light, no appliances. */
  counter?: { spec?: SinkSpec; mount?: string; slab?: { l: number; w: number } };
  /** The cutting plane of the cabinet section: across the counter at `s` along the run, looking along the run. */
  cut?: { run: string; s: number; n: number; sheet: string };
  /** The soffit plan: soffits in solid lines and dimensioned, cabinets light; elsewhere soffits show as overhead dashed lines. */
  soffit?: boolean;
}) {
  const isSelected = (id: string) => (selectedIds ? selectedIds.has(id) : selectedId === id);
  const t = design.room.wallThickness;
  const shape = roomShape(design.room);
  const frameBox = !print && toScale ? screenBox(design, toScale) : planBox(design, print ? print.scale * 0.12 : undefined, print && mep ? mepTiers(design, mep.items) : print && finish ? 1 : print && demo ? 4 : print && (counter || soffit) ? 3 : undefined);
  const fs = frameBox.fs;
  const mono = !!print;
  const frames = new Map(allFrames(design).map((f) => [f.id, f]));

  // on screen the floor and walls show in the colors picked for them
  const uses = design.finishes?.uses;

  const down = (target: DrawTarget) => (e: ReactPointerEvent<SVGElement>) => {
    if (!onTargetDown) return;
    e.stopPropagation();
    onTargetDown(e, target);
  };

  const hangs = (i: PlacedItem) => i.mountHeight > 0 && i.style !== "ready_vanity" && i.style !== "sink"; // a wall-hung vanity is not above anything
  const lower = design.items.filter((i) => !hangs(i)).sort((a, b) => Number(a.style === "sink") - Number(b.style === "sink"));
  const upper = design.items.filter(hangs);

  // the selected island, or the floor run the selected piece stands on, gets a turn handle
  const selectedItemRun = design.items.find((i) => i.id === selectedId)?.run;
  const turnRun = onTargetDown && (selectedIds?.size ?? 1) <= 1 ? (design.islands.find((i) => i.id === selectedId || i.id === selectedItemRun) ?? null) : null;

  /** One piece: its outline and its code, or (on the printed plan, where codes go on top of everything) just one of them. */
  const drawItem = (it: PlacedItem, isUpper: boolean, part: "all" | "shape" | "label" = "all") => {
    const frame = frames.get(it.run);
    if (!frame) return null;
    const quad = itemQuad(it, frame);
    const own = finishPaint(catalog, design, it);
    // from above, a finished vanity is its top
    const top = vanitySpec(it.productId).topHex;
    const paint = mono ? monoPaint(own) : it.style === "ready_vanity" ? { ...own, color: top, fill: top, ink: inkOn(top) } : own;
    const hidden = mono && planLine(design, it) === "hidden";
    const selected = isSelected(it.id);
    const problem = problemIds?.has(it.id);
    const f0 = pointOn(frame, it.offset, it.depth);
    const f1 = pointOn(frame, it.offset + it.width, it.depth);
    // on the printed plan, a label under a hood or cabinet moves in front of it
    const cover = mono && planLine(design, it) === "hidden"
      ? Math.max(0, ...design.items.filter((o) => o.run === it.run && o.mountHeight > 0 && o.offset < it.offset + it.width - 0.01 && it.offset < o.offset + o.width - 0.01).map((o) => o.depth))
      : 0;
    const labelPoint = pointOn(frame, it.offset + it.width / 2, isUpper ? Math.min(it.depth * 0.38, 5) : cover > 0 ? Math.max(cover + (it.depth - cover) / 2, it.depth * 0.66) : it.depth * 0.66);
    const label = it.category === "fixture" ? (it.style === "mirror" || it.style === "sink" ? "" : itemLabel(it)) : itemLabel(it);
    if (it.style === "toilet") { const p = pointOn(frame, it.offset + it.width / 2, 4.4); labelPoint.x = p.x; labelPoint.y = p.y; }
    if (it.style === "shower" || it.style === "bathtub") { const p = pointOn(frame, it.offset + it.width / 2, it.depth * (it.style === "shower" ? 0.76 : 0.5)); labelPoint.x = p.x; labelPoint.y = p.y; }
    if (it.style === "ready_vanity") { const p = pointOn(frame, it.offset + it.width / 2, it.depth - 1.6); labelPoint.x = p.x; labelPoint.y = p.y; }
    let span = Math.min(it.width, it.depth);
    const bowl = it.category === "vanity" ? sinkCenter(it) : null;
    if (bowl !== null) {
      // clear of the bowl: on the drawer side when there is one, else along the front edge
      const c = it.offset + it.width / 2;
      const side = Math.abs(bowl - c) > 1;
      const p = side ? pointOn(frame, bowl > c ? (it.offset + bowl - 8.5) / 2 : (it.offset + it.width + bowl + 8.5) / 2, it.depth * 0.5) : pointOn(frame, c, it.depth - 2.4);
      labelPoint.x = p.x;
      labelPoint.y = p.y;
      if (side) span = it.width / 2 - 8.5 + Math.abs(bowl - c);
    }
    const lfs = Math.min(fs * 0.85, Math.max(span / Math.max(label.length * 0.62, 1), fs * 0.45));
    const text = (
      <text
        key={`label-${it.id}`}
        x={labelPoint.x}
        y={labelPoint.y + lfs * 0.35}
        fontSize={lfs}
        textAnchor="middle"
        fill={mono ? "#1A1D1F" : paint.ink}
        fontWeight={600}
        stroke={mono ? "#FFFFFF" : undefined}
        strokeWidth={mono ? lfs * 0.25 : undefined}
        paintOrder="stroke"
        style={{ pointerEvents: "none" }}
      >
        {label}
      </text>
    );
    if (part === "label") return text;
    return (
      <g key={it.id} onPointerDown={down({ kind: "item", id: it.id })} style={{ cursor: onTargetDown ? "grab" : undefined }}>
        <polygon
          points={pointsAttr(quad)}
          fill={mono ? (hidden ? "none" : "#FFFFFF") : paint.fill}
          fillOpacity={mono ? 1 : isUpper ? 0.55 : 1}
          stroke={problem ? PROBLEM : it.style === "toilet" || it.style === "sink" ? "none" : "#1A1D1F"}
          strokeWidth={problem ? 0.7 : mono ? (hidden ? 0.3 : 0.45) : 0.35}
          strokeDasharray={mono ? (hidden ? `${fs * 0.5} ${fs * 0.3}` : undefined) : isUpper ? "1.6 1" : undefined}
        />
        {it.tint && !mono ? <g className="tinted" style={{ "--tint": it.tint } as CSSProperties}><FixturePlan design={design} item={it} frame={frame} /></g> : <FixturePlan design={design} item={it} frame={frame} />}
        {!isUpper && !mono && it.style !== "toilet" && it.style !== "sink" && it.style !== "shower" && <line x1={f0.x} y1={f0.y} x2={f1.x} y2={f1.y} stroke="#1A1D1F" strokeWidth={0.8} />}
        {selected && <polygon points={pointsAttr(runQuad(frame, it.offset - 0.6, it.offset + it.width + 0.6, -0.6, it.depth + 0.6))} fill="none" stroke={SELECT} strokeWidth={1.1} />}
        {part === "all" ? text : null}
      </g>
    );
  };

  const floor = pointsAttr(shape.inner);
  const wallColor = (id: string) => (selectedRun === id ? "#5A4A1E" : "#33363A");
  /**
   * Where each elevation marker sits: inside the room, just past the base cabinets along the middle of its
   * wall; a marker that would touch one placed before it slides along its wall until it is clear.
   */
  const markerCenters = new Map<string, { x: number; y: number }>();
  // the island location strings (drawn below), which the markers keep clear of
  const minX = Math.min(...shape.inner.map((p) => p.x));
  const minY = Math.min(...shape.inner.map((p) => p.y));
  const dimIslands = print ? design.islands.filter((isl) => design.items.some((i) => i.run === isl.id) && Math.abs(((isl.rotation % 90) + 90) % 90) < 0.01) : [];
  const islandDims: [Vec, Vec][] = dimIslands.flatMap((isl) => {
    const r = islandRect(design, isl);
    const y = r.y0 - fs * 1.6;
    const x = r.x0 - fs * 1.6;
    return [[{ x: minX, y }, { x: r.x1, y }], [{ x, y: minY }, { x, y: r.y0 }]] as [Vec, Vec][];
  });
  const segDist = (p: Vec, [a, b]: [Vec, Vec]) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
    return Math.hypot(p.x - (a.x + dx * k), p.y - (a.y + dy * k));
  };
  if (print) {
    const r = print.scale * 0.3125;
    for (const m of marks ?? []) {
      const w = frames.get(m.wallId);
      if (!w) continue;
      // how far into the room things reach at a spot: cabinets, open appliance doors, a door swing
      const reachAt = (s: number) => {
        let d = 0;
        for (const i of design.items) {
          if (i.run !== w.id || hangs(i) || i.offset > s + r * 1.2 || i.offset + i.width < s - r * 1.2) continue;
          d = Math.max(d, i.depth + (doorReach(i)?.reach ?? 0));
        }
        for (const op of openingsOn(design, w.id)) {
          if (op.type === "door" && op.offset < s + r * 1.2 && op.offset + op.width > s - r * 1.2) d = Math.max(d, op.width);
        }
        return d;
      };
      const at = (s: number) => pointOn(w, s, reachAt(s) + r * 1.6);
      // the section cut's bubble, so the elevation marker does not sit beside another "1"
      const cutF = cut ? frames.get(cut.run) : null;
      const cutBubble = cut && cutF ? pointOn(cutF, cut.s, Math.max(24, ...design.items.filter((i) => i.run === cut.run && i.offset <= cut.s && cut.s <= i.offset + i.width).map((i) => i.depth)) + r * 1.6) : null;
      const clear = (p: { x: number; y: number }) =>
        [...markerCenters.values()].every((c) => Math.hypot(c.x - p.x, c.y - p.y) >= r * 2.4) && islandDims.every((seg) => segDist(p, seg) >= r * 1.4)
        && (!cutBubble || Math.hypot(cutBubble.x - p.x, cutBubble.y - p.y) >= r * 4.5);
      let best: { x: number; y: number } | null = null;
      let bestScore = Infinity;
      for (let s0 = r * 1.5; s0 <= w.length - r * 1.5; s0 += r * 0.5) {
        const p = at(s0);
        if (!clear(p)) continue;
        const score = reachAt(s0) + Math.abs(s0 - w.length / 2) * 0.15;
        if (score < bestScore) { best = p; bestScore = score; }
      }
      markerCenters.set(w.id, best ?? at(w.length / 2));
    }
  }
  const markerCenter = (wallId: string) => markerCenters.get(wallId) ?? null;

  return (
    <svg
      className={className}
      overflow={print && notes?.length ? "visible" : undefined}
      viewBox={`${frameBox.x} ${frameBox.y} ${frameBox.width} ${frameBox.height}`}
      xmlns="http://www.w3.org/2000/svg"
      fontFamily="'Source Sans 3', Helvetica, Arial, sans-serif"
      onPointerDown={(e) => onBackgroundDown?.(e)}
      style={print
        ? { width: `${frameBox.width / print.scale}in`, height: `${frameBox.height / print.scale}in`, display: "block" }
        : { touchAction: "none", userSelect: "none", ...(toScale ? { width: `${(frameBox.width / toScale) * zoom}in`, height: `${(frameBox.height / toScale) * zoom}in` } : {}) }}
    >
      <PaintDefs catalog={catalog} />
      <defs>
        <pattern id="newwall" patternUnits="userSpaceOnUse" width={3} height={3} patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={3} stroke="#000000" strokeWidth={0.35} />
        </pattern>
        <pattern id="soffit-hatch" patternUnits="userSpaceOnUse" width={4} height={4} patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={4} stroke="#9A9DA0" strokeWidth={0.25} />
        </pattern>
        <pattern id="blocking" patternUnits="userSpaceOnUse" width={2} height={2}>
          <path d="M 0 0 L 2 2 M 2 0 L 0 2" stroke="#000000" strokeWidth={0.2} />
        </pattern>
        <pattern id="floorgrid" patternUnits="userSpaceOnUse" width={12} height={12}>
          <path d="M 12 0 L 0 0 0 12" fill="none" stroke="#E4E2DC" strokeWidth={0.2} />
        </pattern>
      </defs>
      <polygon points={floor} fill={(!mono && uses?.floor?.hex) || "#FFFFFF"} />
      {mono || uses?.floor?.size ? null : <polygon points={floor} fill="url(#floorgrid)" />}
      {!mono && uses?.floor && <FloorPattern design={design} entry={uses.floor} clipId="floor-clip" />}
      {finish?.data.uses.floor && <FloorPattern design={design} entry={finish.data.uses.floor} clipId="finish-floor-clip" paper />}

      {shape.walls.map((w) => {
        const band = pointsAttr([w.origin, w.end, w.outerEnd, w.outerStart]);
        const status = design.room.walls.find((x) => x.id === w.id)?.status;
        if (print && demo) {
          // existing walls in outline, new ones hatched, a wall coming out light and dashed (K&B drawing standards, Chapter 9)
          if (w.open) return status === "removed"
            ? <polygon key={w.id} points={band} fill="none" stroke="#6D7276" strokeWidth={0.3} strokeDasharray={`${fs * 0.6} ${fs * 0.4}`} />
            : <line key={w.id} x1={w.origin.x} y1={w.origin.y} x2={w.end.x} y2={w.end.y} stroke="#6D7276" strokeWidth={0.3} strokeDasharray="3 2" />;
          return <polygon key={w.id} points={band} fill={status === "new" ? "url(#newwall)" : "#FFFFFF"} stroke="#000000" strokeWidth={0.45} />;
        }
        return (
          <g key={w.id} onPointerDown={down({ kind: "wall", id: w.id })} style={{ cursor: onTargetDown ? "pointer" : undefined }}>
            {w.open ? (
              <>
                <polygon points={band} fill="transparent" />
                <line x1={w.origin.x} y1={w.origin.y} x2={w.end.x} y2={w.end.y} stroke={wallColor(w.id)} strokeWidth={0.5} strokeDasharray="3 2" />
              </>
            ) : (
              print && (mep || finish)
                ? <polygon points={band} fill="#FFFFFF" stroke="#000000" strokeWidth={0.45} strokeLinejoin="miter" />
                : <polygon points={band} fill={wallColor(w.id)} stroke={wallColor(w.id)} strokeWidth={0.15} strokeLinejoin="round" />
            )}
          </g>
        );
      })}

      {(design.partitions ?? []).map((p) => {
        const band = pointsAttr(partitionQuad(design, p));
        const on = isSelected(p.id);
        const outline = print && (mep || finish || demo);
        const fill = outline ? (demo && p.status === "new" ? "url(#newwall)" : "#FFFFFF") : on ? "#5A4A1E" : "#33363A";
        return (
          <polygon key={p.id} points={band} fill={fill} stroke={outline ? "#000000" : fill} strokeWidth={outline ? 0.45 : 0.15}
            onPointerDown={down({ kind: "partition", id: p.id })} style={{ cursor: onTargetDown ? "move" : undefined }} />
        );
      })}
      {!mono && uses?.walls?.hex && [...frames.values()].filter((f) => f.kind === "wall" && !f.open).map((f) => (
        <polygon key={`paint-${f.id}`} points={pointsAttr(runQuad(f, 0, f.length, -1.6, 0))} fill={uses.walls!.hex} stroke="#33363A" strokeWidth={0.2} style={{ pointerEvents: "none" }} />
      ))}

      {design.openings.map((op) => {
        const frame = frames.get(op.wall);
        if (!frame) return null;
        const t = frame.thickness ?? design.room.wallThickness;
        const selected = isSelected(op.id);
        const problem = problemIds?.has(op.id);
        const hit = pointsAttr(runQuad(frame, op.offset, op.offset + op.width, -t, Math.min(op.width, 12)));
        if (op.status === "close") {
          // an existing opening to be closed up: solid wall in the finished room; the construction plan shows
          // the infill hatched as new wall, and the editor keeps it visible so it can be changed back
          if (print && !demo) return null;
          const infill = pointsAttr(runQuad(frame, op.offset, op.offset + op.width, -t, 0));
          const c = pointOn(frame, op.offset + op.width / 2, fs * 1.6);
          return (
            <g key={op.id} onPointerDown={down({ kind: "opening", id: op.id })} style={{ cursor: onTargetDown ? "grab" : undefined }}>
              <polygon points={hit} fill="transparent" />
              <polygon points={infill} fill="url(#newwall)" stroke="#000000" strokeWidth={0.45} />
              <text x={c.x} y={c.y + fs * 0.3} fontSize={fs * 0.7} textAnchor="middle" fontWeight={700} fill="#1A1D1F" stroke="#FFFFFF" strokeWidth={fs * 0.2} paintOrder="stroke">
                {`CLOSE EXISTING ${op.type === "door" ? "DOOR" : op.type === "window" ? "WINDOW" : "OPENING"}`}
              </text>
              {(selected || problem) && (
                <polygon points={pointsAttr(runQuad(frame, op.offset, op.offset + op.width, -t - 0.6, 0.6))} fill="none" stroke={selected ? SELECT : PROBLEM} strokeWidth={1.1} />
              )}
            </g>
          );
        }
        return (
          <g key={op.id} onPointerDown={down({ kind: "opening", id: op.id })} style={{ cursor: onTargetDown ? "grab" : undefined }}>
            <polygon points={hit} fill="transparent" />
            <OpeningPlan op={op} frame={frame} t={t} solid={!!(print && (demo || soffit))} />
            {print && demo?.keys.get(op.id) && (() => {
              // a new door or window: the hexagonal key, inside the room in front of it
              const c = pointOn(frame, op.offset + op.width / 2, op.type === "door" ? Math.min(op.width * 0.45, 16) : fs * 2.6);
              const r = fs * 1.15;
              const hex = Array.from({ length: 6 }, (_, k) => ({ x: c.x + r * Math.cos((Math.PI / 3) * k), y: c.y + r * Math.sin((Math.PI / 3) * k) }));
              return (
                <g>
                  <polygon points={pointsAttr(hex)} fill="#FFFFFF" stroke="#000000" strokeWidth={0.35} />
                  <text x={c.x} y={c.y + fs * 0.3} fontSize={fs * 0.8} textAnchor="middle" fontWeight={700}>{demo.keys.get(op.id)}</text>
                </g>
              );
            })()}
            {(selected || problem) && (
              <polygon points={pointsAttr(runQuad(frame, op.offset, op.offset + op.width, -t - 0.6, 0.6))} fill="none" stroke={selected ? SELECT : PROBLEM} strokeWidth={1.1} />
            )}
          </g>
        );
      })}

      {design.islands.map((isl) => {
        const on = design.items.filter((i) => i.run === isl.id);
        // a single piece standing on its own floor run needs no box around it; the printed plan shows only the cabinets and top
        if (print || (isl.auto && on.length <= 1)) return null;
        const r = islandRect(design, isl);
        const frame = islandFrame(design, isl);
        const back = pointOn(frame, frame.length / 2, -fs * 0.9);
        const selected = isSelected(isl.id);
        return (
          <g key={isl.id} onPointerDown={down({ kind: "island", id: isl.id })} style={{ cursor: onTargetDown ? "move" : undefined }}>
            <rect x={r.x0 - 1.5} y={r.y0 - 1.5} width={r.x1 - r.x0 + 3} height={r.y1 - r.y0 + 3} fill="#F4F3EF" stroke={selected || selectedRun === isl.id ? SELECT : "#8A8D90"} strokeWidth={selected ? 1.1 : 0.4} strokeDasharray="2 1.2" />
            {/* the name tag is the handle for moving the island */}
            <text x={back.x} y={back.y + fs * 0.3} fontSize={fs * 0.75} textAnchor="middle" fill={selected ? "#1A1D1F" : "#6D7276"} fontWeight={600}>
              {"\u2725 "}
              {isl.name}
            </text>
          </g>
        );
      })}

      {print && soffit ? (
        <g>
          {/* cabinets light; the soffits below the ceiling in solid lines, with their bottom height */}
          {design.items.map((it) => {
            const frame = frames.get(it.run);
            return frame ? <polygon key={it.id} points={pointsAttr(itemQuad(it, frame))} fill="none" stroke="#C4C6C8" strokeWidth={0.18} /> : null;
          })}
          {soffitsOf(design).map((so) => {
            const q = soffitQuad(design, so);
            const f = frames.get(so.wall);
            if (!q || !f) return null;
            const c = pointOn(f, (so.s0 + so.s1) / 2, so.depth / 2);
            return (
              <g key={so.id}>
                <polygon points={pointsAttr(q)} fill="url(#soffit-hatch)" stroke="#000000" strokeWidth={0.5} />
                <text x={c.x} y={c.y + fs * 0.3} fontSize={fs * 0.8} textAnchor="middle" fontWeight={700} stroke="#FFFFFF" strokeWidth={fs * 0.25} paintOrder="stroke">SOFFIT, BOTTOM {fmtIn(so.bottom)} AFF</text>
                <DimAligned p0={pointOn(f, so.s1, 0)} p1={pointOn(f, so.s1, so.depth)} o={f.u} d={fs * 1.2} fs={fs * 0.75} />
              </g>
            );
          })}
        </g>
      ) : print && counter ? (
        <g>
          {/* the base cabinets in a very light line under the work surfaces; appliances are not drawn */}
          {design.items.filter((it) => it.mountHeight === 0 && it.category !== "appliance").map((it) => {
            const frame = frames.get(it.run);
            return frame ? <polygon key={it.id} points={pointsAttr(itemQuad(it, frame))} fill="none" stroke="#C4C6C8" strokeWidth={0.18} /> : null;
          })}
          {counterOutlines(design, frames).map((q, i) => (
            <polygon key={`ctr-${i}`} points={pointsAttr(q)} fill="none" stroke="#000000" strokeWidth={0.5} />
          ))}
          {sinkCuts(design, frames, counter.spec, counter.mount).map((c, i) => {
            const f = frames.get(c.run)!;
            const mid = pointOn(f, c.s, (c.back + c.front) / 2);
            const cl0 = pointOn(f, c.s, c.back + 1);
            const cl1 = pointOn(f, c.s, c.front - 1);
            const dash = `${fs * 1.2} ${fs * 0.25} ${fs * 0.25} ${fs * 0.25}`;
            return (
              <g key={`sink-${i}`}>
                {c.outline ? (
                  c.apron
                    ? <polyline points={pointsAttr([c.outline[3], c.outline[0], c.outline[1], c.outline[2]])} fill="none" stroke="#000000" strokeWidth={0.45} />
                    : <polygon points={pointsAttr(c.outline)} fill="#FFFFFF" stroke="#000000" strokeWidth={0.45} />
                ) : (
                  <text x={mid.x} y={mid.y} fontSize={fs * 0.7} textAnchor="middle" fill="#000000">SINK: CUTOUT PER TEMPLATE</text>
                )}
                <line x1={cl0.x} y1={cl0.y} x2={cl1.x} y2={cl1.y} stroke="#000000" strokeWidth={0.18} strokeDasharray={dash} />
                {c.holes.map((h, k) => counter.spec?.holeSize
                  ? <circle key={k} cx={h.x} cy={h.y} r={counter.spec.holeSize / 2} fill="#FFFFFF" stroke="#000000" strokeWidth={0.3} />
                  : <g key={k}><line x1={h.x - 1} y1={h.y} x2={h.x + 1} y2={h.y} stroke="#000" strokeWidth={0.25} /><line x1={h.x} y1={h.y - 1} x2={h.x} y2={h.y + 1} stroke="#000" strokeWidth={0.25} /></g>)}
                {c.holes.length > 1 && (
                  <DimAligned p0={c.holes[0]} p1={c.holes[c.holes.length - 1]} o={{ x: -f.n.x, y: -f.n.y }} d={fs * 0.9} fs={fs * 0.7} />
                )}
                {c.holes.length > 0 && c.holeT !== null && (() => {
                  // how far the faucet holes sit from the back edge of the counter
                  const side = (counter.spec?.cutout?.w ?? 20) / 2 + fs * 1.5;
                  return <DimAligned p0={pointOn(f, c.s + side, c.back)} p1={pointOn(f, c.s + side, c.holeT)} o={f.u} d={0} fs={fs * 0.7} />;
                })()}
              </g>
            );
          })}
          {/* seams: a heavy line across the top where pieces meet, labeled */}
          {counter.slab && counterLayout(design, frames, counter.slab).seams.map((sm, i) => {
            const f = frames.get(sm.run)!;
            const a = pointOn(f, sm.s, sm.t0);
            const b = pointOn(f, sm.s, sm.t1);
            const lab = pointOn(f, sm.s, sm.t1 + fs * 1.1);
            return (
              <g key={`seam-${i}`}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#000000" strokeWidth={0.9} />
                <text x={lab.x} y={lab.y + fs * 0.3} fontSize={fs * 0.7} textAnchor="middle" fontWeight={700} stroke="#FFFFFF" strokeWidth={fs * 0.2} paintOrder="stroke">{sm.warn ? "SEAM*" : "SEAM"}</text>
              </g>
            );
          })}
          {/* the clear opening between the counters at each range */}
          {shape.walls.flatMap((w) => rangeOpenings(design, w.id).map((r, i) => (
            <g key={`rng-${w.id}-${i}`}>
              <DimAligned p0={pointOn(w, r.s0, r.depth)} p1={pointOn(w, r.s1, r.depth)} o={w.n} d={fs * 1.2} fs={fs * 0.75} label={`${fmtIn(r.s1 - r.s0)} RANGE OPENING`} />
            </g>
          )))}
          {/* counter depth at the end of each run */}
          {[...frames.values()].filter((f) => f.kind === "wall").flatMap((f) => counterRuns(design, f.id).map(([a, b], i) => {
            const depth = Math.max(...design.items.filter((it) => it.run === f.id && it.mountHeight === 0 && it.offset < b && a < it.offset + it.width && COUNTER_STYLES.has(it.style)).map((it) => it.depth)) + OVERHANG;
            const sAt = b - Math.min(6, (b - a) / 3);
            return <DimAligned key={`dep-${f.id}-${i}`} p0={pointOn(f, sAt, 0)} p1={pointOn(f, sAt, depth)} o={f.u} d={0} fs={fs * 0.75} />;
          }))}
        </g>
      ) : print && demo ? (
        <g>
          {/* blocking in the wall for the wall cabinets and hood; no cabinets on the construction plan */}
          {blockingSpans(design).map((b, i) => {
            const f = frames.get(b.wall);
            if (!f) return null;
            return <polygon key={`blk-${i}`} points={pointsAttr(runQuad(f, b.s0, b.s1, -1.5, 0))} fill="url(#blocking)" stroke="#000000" strokeWidth={0.2} />;
          })}
        </g>
      ) : finish ? (
        <g style={{ pointerEvents: "none" }}>
          {/* cabinets and appliances light, the work surfaces in a medium line */}
          {design.items.map((it) => {
            const frame = frames.get(it.run);
            if (!frame) return null;
            return <polygon key={it.id} points={pointsAttr(itemQuad(it, frame))} fill="#FFFFFF" stroke="#8A8D90" strokeWidth={0.22} />;
          })}
          {design.items.filter((it) => it.category === "fixture").map((it) => {
            const frame = frames.get(it.run);
            return frame ? <g key={`fx-${it.id}`} opacity={0.45}><FixturePlan design={design} item={it} frame={frame} /></g> : null;
          })}
          {counterOutlines(design, frames).map((q, i) => (
            <polygon key={`ctr-${i}`} points={pointsAttr(q)} fill="#FFFFFF" stroke="#000000" strokeWidth={0.4} />
          ))}
        </g>
      ) : mep && (print || !onTargetDown) ? (
        <g opacity={print ? 1 : 0.4} style={{ pointerEvents: "none" }}>
          {/* cabinets, counters and appliances kept light, so the symbols read first */}
          {counterOutlines(design, frames).map((q, i) => (
            <polygon key={`ctr-${i}`} points={pointsAttr(q)} fill="none" stroke="#A6A9AC" strokeWidth={0.3} />
          ))}
          {design.items.map((it) => {
            const frame = frames.get(it.run);
            if (!frame) return null;
            const hidden = planLine(design, it) === "hidden";
            return <polygon key={it.id} points={pointsAttr(itemQuad(it, frame))} fill="none" stroke="#A6A9AC" strokeWidth={0.25} strokeDasharray={hidden ? `${fs * 0.5} ${fs * 0.3}` : undefined} />;
          })}
          {design.items.filter((it) => it.category === "fixture" || it.category === "vanity").map((it) => {
            const frame = frames.get(it.run);
            return frame ? <g key={`fx-${it.id}`} opacity={0.4}><FixturePlan design={design} item={it} frame={frame} /></g> : null;
          })}
        </g>
      ) : mono ? (
        <>
          {/* cut at the ceiling: what is under the counter first, then the countertop, then what is seen from above */}
          {design.items.filter((it) => planLine(design, it) === "hidden").map((it) => drawItem(it, hangs(it), "shape"))}
          {counterOutlines(design, frames).map((q, i) => (
            <polygon key={`ctr-${i}`} points={pointsAttr(q)} fill="none" stroke="#1A1D1F" strokeWidth={0.45} />
          ))}
          {[...lower, ...upper].filter((it) => planLine(design, it) === "object").map((it) => drawItem(it, hangs(it), "shape"))}
          {design.items.map((it) => {
            const frame = frames.get(it.run);
            if (!frame) return null;
            const dash = `${fs * 0.5} ${fs * 0.3}`;
            return (
              <g key={`door-${it.id}`}>
                {applianceDoors(it, frame).map((sh, i) =>
                  sh.kind === "line" ? <line key={i} x1={sh.a.x} y1={sh.a.y} x2={sh.b.x} y2={sh.b.y} stroke="#1A1D1F" strokeWidth={0.3} strokeDasharray={dash} />
                  : sh.kind === "arc" ? <path key={i} d={`M ${sh.from.x} ${sh.from.y} A ${sh.r} ${sh.r} 0 0 ${sh.sweep} ${sh.to.x} ${sh.to.y}`} fill="none" stroke="#1A1D1F" strokeWidth={0.25} strokeDasharray={dash} />
                  : <polygon key={i} points={pointsAttr(sh.pts)} fill="none" stroke="#1A1D1F" strokeWidth={0.3} strokeDasharray={dash} />,
                )}
              </g>
            );
          })}
          {design.items.map((it) => drawItem(it, hangs(it), "label"))}
        </>
      ) : (
        <>
          {lower.map((it) => drawItem(it, false))}
          {upper.map((it) => drawItem(it, true))}
        </>
      )}

      {!soffit && !finish && !counter && !demo && soffitsOf(design).map((so) => {
        // overhead: a soffit is above the cut, so it is a dashed line, its height noted (K&B drawing standards)
        const q = soffitQuad(design, so);
        const f = frames.get(so.wall);
        if (!q || !f) return null;
        const c = pointOn(f, (so.s0 + so.s1) / 2, so.depth + fs * 0.9);
        const heavy = !!(mep && print);
        return (
          <g key={`so-${so.id}`} style={{ pointerEvents: "none" }}>
            <polygon points={pointsAttr(q)} fill="none" stroke="#1A1D1F" strokeWidth={heavy ? 0.6 : 0.35} strokeDasharray={`${fs * 1.6} ${fs * 0.6}`} />
            {(
              <text x={c.x} y={c.y + fs * 0.3} fontSize={fs * 0.7} textAnchor="middle" fill="#1A1D1F" stroke="#FFFFFF" strokeWidth={fs * 0.2} paintOrder="stroke">SOFFIT ABOVE, {fmtIn(so.bottom)} AFF</text>
            )}
          </g>
        );
      })}

      {(design.partitions ?? []).map((p) => {
        // how long it is and where its openings are, and the clear floor on each side of it
        const on = isSelected(p.id);
        if (print ? !!(mep || finish || counter || soffit) : !on) return null;
        const faces = [frames.get(`${p.id}:a`)!, frames.get(`${p.id}:b`)!];
        const f = faces[0];
        const stops = [0, ...design.openings.filter((o) => o.wall === `${p.id}:a` || o.wall === `${p.id}:b`).flatMap((o) => (o.wall === f.id ? [o.offset, o.offset + o.width] : [f.length - o.offset - o.width, f.length - o.offset])).sort((a, b) => a - b), f.length];
        // where the line across the floor runs clear of the pieces, when there is such a place
        const quads = design.items.flatMap((i) => { const on = frames.get(i.run); return on ? [itemQuad(i, on)] : []; });
        const spotOn = (g: RunFrame) => [0.2, 0.35, 0.5, 0.65, 0.8, 0.1, 0.9].map((k) => g.length * k).find((at) => {
          const across = clearAcross(design, g, at) ?? 0;
          return [-4, 0, 4].every((off) => Array.from({ length: 24 }, (_, k) => pointOn(g, at + off, (across * (k + 0.5)) / 24)).every((q) => !quads.some((x) => insideQuad(q, x))));
        }) ?? g.length * 0.2;
        return (
          <g key={`dim-${p.id}`} style={{ pointerEvents: "none" }}>
            <DimChain origin={f.origin} u={f.u} o={f.n} d={fs * 1.3} stops={stops} fs={fs * 0.8} from={0} />
            {faces.map((g) => {
              const at = spotOn(g);
              const across = clearAcross(design, g, at);
              return across ? <DimAligned key={g.id} p0={pointOn(g, at, 0)} p1={pointOn(g, at, across)} o={g.u} d={0} fs={fs * 0.8} /> : null;
            })}
          </g>
        );
      })}

      {mep && <MepLayer design={design} items={mep.items} selectedId={mep.selectedId} onDown={mep.onDown} fs={fs} />}

      {turnRun && !(mep && print) && <TurnHandle design={design} run={turnRun} fs={fs} onDown={down({ kind: "turn", id: turnRun.id })} live={!!onTargetDown} />}

      {shape.walls.map((w) => {
        const mid = pointOn(w, w.length / 2, -(t + fs * 3.6));
        const on = selectedRun === w.id;
        return (
          <g key={`tag-${w.id}`}>
            {/* one unit on a drawing: inches and fractions on the printed plan (K&B drawing standards) */}
            {print && soffit ? (() => {
              // the soffit plan is dimensioned like a floor plan: where each soffit starts and stops, then the wall
              if (w.open) return null;
              const o = { x: -w.n.x, y: -w.n.y };
              const runs = soffitsOf(design).filter((so) => so.wall === w.id);
              const step = fs * 1.4;
              const tiers: React.ReactNode[] = [];
              if (runs.length) tiers.push(<DimChain key="so" origin={w.origin} u={w.u} o={o} d={t + step} stops={[0, ...runs.flatMap((so) => [so.s0, so.s1]), w.length]} fs={fs * 0.8} from={t} />);
              tiers.push(<DimChain key="all" origin={w.origin} u={w.u} o={o} d={t + step * (runs.length ? 2 : 1)} stops={[0, w.length]} fs={fs * 0.8} from={t} />);
              return tiers;
            })() : print && counter ? (() => {
              // up to three strings: the cutout centers, the counter length, the wall length (K&B drawing standards, Chapter 13)
              if (w.open) return null;
              const o = { x: -w.n.x, y: -w.n.y };
              const tiers: React.ReactNode[] = [];
              const step = fs * 1.4;
              let d = t + step;
              const cuts = sinkCuts(design, frames, counter.spec, counter.mount).filter((c) => c.run === w.id);
              if (cuts.length) {
                const centers = new Map<number, { x: number; y: number }>();
                for (const c of cuts) centers.set(Math.round(c.s * 1000) / 1000, pointOn(w, c.s, (c.back + c.front) / 2));
                tiers.push(<DimChain key="cut" origin={w.origin} u={w.u} o={o} d={d} stops={[0, ...centers.keys(), w.length]} fs={fs * 0.8} from={t} centers={centers} />);
                d += step;
              }
              const spans = counterRuns(design, w.id);
              // with the slab size known, the counter string also gives each piece's length
              const seamStops = counter.slab ? counterLayout(design, frames, counter.slab).seams.filter((sm) => sm.run === w.id).map((sm) => sm.s) : [];
              if (spans.length) {
                tiers.push(<DimChain key="ctr" origin={w.origin} u={w.u} o={o} d={d} stops={[0, ...spans.flat(), ...seamStops, w.length]} fs={fs * 0.8} from={t} />);
                d += step;
              }
              tiers.push(<DimChain key="all" origin={w.origin} u={w.u} o={o} d={d} stops={[0, w.length]} fs={fs * 0.8} from={t} />);
              return tiers;
            })() : print && demo ? (() => {
              // only the changes: new openings by their centerlines from the corner, the blocking, and a new wall's length
              const o = { x: -w.n.x, y: -w.n.y };
              const tiers: React.ReactNode[] = [];
              const step = fs * 1.4;
              let d = t + step;
              const fresh = design.openings.filter((op) => op.wall === w.id && op.status === "new");
              if (fresh.length) {
                const centers = new Map<number, { x: number; y: number }>();
                for (const op of fresh) {
                  const c = op.offset + op.width / 2;
                  centers.set(Math.round(c * 1000) / 1000, pointOn(w, c, 0));
                }
                tiers.push(<DimChain key="cl" origin={w.origin} u={w.u} o={o} d={d} stops={[0, ...centers.keys(), w.length]} fs={fs * 0.8} from={t} centers={centers} />);
                d += step;
              }
              // openings being closed: where the infill starts and stops
              const shut = design.openings.filter((op) => op.wall === w.id && op.status === "close");
              if (shut.length) {
                tiers.push(<DimChain key="shut" origin={w.origin} u={w.u} o={o} d={d} stops={[0, ...shut.flatMap((op) => [op.offset, op.offset + op.width]), w.length]} fs={fs * 0.8} from={t} />);
                d += step;
              }
              const blk = blockingSpans(design).filter((b) => b.wall === w.id);
              if (blk.length) {
                tiers.push(<DimChain key="blk" origin={w.origin} u={w.u} o={o} d={d} stops={[0, ...blk.flatMap((b) => [b.s0, b.s1]), w.length]} fs={fs * 0.8} from={t} />);
                d += step;
              }
              if (design.room.walls.find((x) => x.id === w.id)?.status === "new") tiers.push(<DimChain key="all" origin={w.origin} u={w.u} o={o} d={d} stops={[0, w.length]} fs={fs * 0.8} from={t} />);
              return tiers;
            })() : print && finish ? (() => {
              // the finish plan dimensions only the work surfaces: where each counter starts and stops
              const spans = counterSpans(design, w.id);
              if (w.open || !spans.length) return null;
              return <DimChain origin={w.origin} u={w.u} o={{ x: -w.n.x, y: -w.n.y }} d={t + fs * 1.4} stops={[0, ...spans.flat(), w.length]} fs={fs * 0.8} from={t} />;
            })() : print ? (() => {
              // three strings from the wall out: openings (inner), centerlines (center), overall (outer)
              const o = { x: -w.n.x, y: -w.n.y };
              const tiers: React.ReactNode[] = [];
              const step = fs * 1.4;
              let d = t + step;
              const inner = w.open || mep ? [] : openingStops(liveOpenings(design), w.id, w.length);
              if (inner.length > 2) {
                tiers.push(<DimChain key="in" origin={w.origin} u={w.u} o={o} d={d} stops={inner} fs={fs * 0.8} from={t} />);
                d += step;
              }
              const cls = w.open ? [] : centerlines(design, w.id);
              if (cls.length) {
                const centers = new Map<number, { x: number; y: number }>();
                for (const c of cls) {
                  const key = Math.round(c * 1000) / 1000;
                  const it = design.items.find((i) => i.run === w.id && (i.style === "ready_vanity" ? sinkCenters(i) : [centerOf(i)]).some((x) => Math.abs(x - c) < 0.25));
                  centers.set(key, pointOn(w, c, (it?.depth ?? 24) / 2));
                }
                tiers.push(<DimChain key="cl" origin={w.origin} u={w.u} o={o} d={d} stops={[0, ...cls, w.length]} fs={fs * 0.8} from={t} centers={centers} />);
                d += step;
              }
              if (mep) {
                // lights are located from two walls: the top wall and the left wall carry their positions
                const lightStops = mepLightStops(design, mep.items, w);
                if (lightStops.length) {
                  tiers.push(<DimChain key="lt" origin={w.origin} u={w.u} o={o} d={d} stops={[0, ...lightStops, w.length]} fs={fs * 0.8} from={t} />);
                  d += step;
                }
              }
              tiers.push(<DimChain key="all" origin={w.origin} u={w.u} o={o} d={d} stops={[0, w.length]} fs={fs * 0.8} from={t} />);
              return tiers;
            })() : (
              <DimAligned p0={w.origin} p1={w.end} o={{ x: -w.n.x, y: -w.n.y }} d={t + fs * 1.4} fs={fs * 0.8} label={`${fmtIn(w.length)}  (${fmtFtIn(w.length)})`} />
            )}
            {print ? null : (
              <g onPointerDown={down({ kind: "wall", id: w.id })} style={{ cursor: onTargetDown ? "pointer" : undefined }}>
                <circle cx={mid.x} cy={mid.y} r={fs * 1.05} fill={on ? "#D03238" : "#FFFFFF"} stroke="#1A1D1F" strokeWidth={0.4} strokeDasharray={w.open ? "1.2 0.8" : undefined} />
                <text x={mid.x} y={mid.y + fs * 0.36} fontSize={fs} textAnchor="middle" fontWeight={700} fill={on ? "#FFFFFF" : "#1A1D1F"}>
                  {w.letter}
                </text>
              </g>
            )}
          </g>
        );
      })}
      {(finish || counter) && dimIslands.map((isl) => {
        const f = frames.get(isl.id);
        if (!f) return null;
        const q = counterOutlines(design, new Map([[isl.id, f]])).flat();
        if (!q.length) return null;
        const x0 = Math.min(...q.map((p) => p.x)), x1 = Math.max(...q.map((p) => p.x));
        const y0 = Math.min(...q.map((p) => p.y)), y1 = Math.max(...q.map((p) => p.y));
        return (
          <g key={`isl-top-${isl.id}`}>
            <DimChain origin={{ x: x0, y: y0 }} u={{ x: 1, y: 0 }} o={{ x: 0, y: -1 }} d={fs * 1.4} fs={fs * 0.8} stops={[0, x1 - x0]} />
            <DimChain origin={{ x: x0, y: y0 }} u={{ x: 0, y: 1 }} o={{ x: -1, y: 0 }} d={fs * 1.4} fs={fs * 0.8} stops={[0, y1 - y0]} />
          </g>
        );
      })}
      {counter && dimIslands.map((isl) => {
        // a sink on the island: its centerline from the end of the island top
        const f = frames.get(isl.id);
        if (!f) return null;
        const cuts = sinkCuts(design, frames, counter.spec, counter.mount).filter((c) => c.run === isl.id);
        if (!cuts.length) return null;
        const len = Math.max(...design.items.filter((i) => i.run === isl.id).map((i) => i.offset + i.width));
        const centers = new Map<number, { x: number; y: number }>();
        for (const c of cuts) centers.set(Math.round((c.s + OVERHANG) * 1000) / 1000, pointOn(f, c.s, (c.back + c.front) / 2));
        return <DimChain key={`isl-sink-${isl.id}`} origin={pointOn(f, -OVERHANG, -OVERHANG)} u={f.u} o={{ x: -f.n.x, y: -f.n.y }} d={fs * 1.4} fs={fs * 0.8}
          stops={[0, ...centers.keys(), len + 2 * OVERHANG]} centers={centers} />;
      })}
      {!finish && !demo && !counter && dimIslands.map((isl) => {
        // an island is located from the walls in two directions, with the centerlines of any fixture on it
        const on = design.items.filter((i) => i.run === isl.id);
        const r = islandRect(design, isl);
        const centers = new Map<number, { x: number; y: number }>();
        for (const it of on.filter((i) => CENTERLINE_STYLES.has(i.style))) {
          const c = itemCenter(design, it);
          if (c) centers.set(Math.round((c.x - minX) * 1000) / 1000, c);
        }
        return (
          <g key={`isl-dim-${isl.id}`}>
            <DimChain origin={{ x: minX, y: r.y0 }} u={{ x: 1, y: 0 }} o={{ x: 0, y: -1 }} d={fs * 1.6} fs={fs * 0.8}
              stops={[0, r.x0 - minX, ...centers.keys()]} centers={centers} />
            <DimChain origin={{ x: r.x0, y: minY }} u={{ x: 0, y: 1 }} o={{ x: -1, y: 0 }} d={fs * 1.6} fs={fs * 0.8} stops={[0, r.y0 - minY]} />
          </g>
        );
      })}
      {print && cut && (() => {
        // the cutting plane: from the wall out past the cabinets, the tail at the wall, the bubble out in the room with its arrow
        const f = frames.get(cut.run);
        if (!f) return null;
        const r = print.scale * 0.3125;
        const depth = Math.max(24, ...design.items.filter((i) => i.run === cut.run && i.offset <= cut.s && cut.s <= i.offset + i.width).map((i) => i.depth));
        const a = pointOn(f, cut.s, -t);
        const end = pointOn(f, cut.s, depth + r * 0.6);
        const c = pointOn(f, cut.s, depth + r * 1.6);
        const tip = { x: c.x + f.u.x * r * 1.75, y: c.y + f.u.y * r * 1.75 };
        const b0 = { x: c.x + f.u.x * r * 0.4 + f.n.x * r * 0.95, y: c.y + f.u.y * r * 0.4 + f.n.y * r * 0.95 };
        const b1 = { x: c.x + f.u.x * r * 0.4 - f.n.x * r * 0.95, y: c.y + f.u.y * r * 0.4 - f.n.y * r * 0.95 };
        const tail = { x: a.x + f.u.x * r * 0.8, y: a.y + f.u.y * r * 0.8 };
        return (
          <g>
            <line x1={a.x} y1={a.y} x2={end.x} y2={end.y} stroke="#000000" strokeWidth={0.7} strokeDasharray={`${fs * 1.4} ${fs * 0.4}`} />
            <line x1={a.x} y1={a.y} x2={tail.x} y2={tail.y} stroke="#000000" strokeWidth={1.4} />
            <polygon points={pointsAttr([tip, b0, b1])} fill="#000000" />
            <circle cx={c.x} cy={c.y} r={r} fill="#FFFFFF" stroke="#000000" strokeWidth={0.6} />
            <line x1={c.x - r} x2={c.x + r} y1={c.y} y2={c.y} stroke="#000000" strokeWidth={0.4} />
            <text x={c.x} y={c.y - r * 0.22} fontSize={r * 0.85} textAnchor="middle" fontWeight={700}>{cut.n}</text>
            <text x={c.x} y={c.y + r * 0.62} fontSize={r * 0.42} textAnchor="middle">{cut.sheet}</text>
          </g>
        );
      })()}
      {print && marks?.map((m) => {
        if (!markerCenter(m.wallId)) return null;
        // Elevation marker: a 5/8" circle with a filled arrow pointing at the wall it looks at, numbered from the north wall clockwise.
        const w = frames.get(m.wallId);
        if (!w) return null;
        const r = print.scale * 0.3125;
        const c = markerCenter(w.id)!;
        const tip = { x: c.x - w.n.x * r * 1.9, y: c.y - w.n.y * r * 1.9 };
        const side = { x: w.u.x * r * 0.75, y: w.u.y * r * 0.75 };
        const baseC = { x: c.x - w.n.x * r * 0.55, y: c.y - w.n.y * r * 0.55 };
        return (
          <g key={`mark-${m.wallId}`}>
            <polygon points={pointsAttr([tip, { x: baseC.x + side.x, y: baseC.y + side.y }, { x: baseC.x - side.x, y: baseC.y - side.y }])} fill="#1A1D1F" />
            <circle cx={c.x} cy={c.y} r={r} fill="#FFFFFF" stroke="#1A1D1F" strokeWidth={0.6} />
            {m.sheet ? (
              <>
                {/* split bubble: the elevation number over the sheet it is drawn on; the separator stays level */}
                <line x1={c.x - r} x2={c.x + r} y1={c.y} y2={c.y} stroke="#1A1D1F" strokeWidth={0.4} />
                <text x={c.x} y={c.y - r * 0.22} fontSize={r * 0.85} textAnchor="middle" fontWeight={700} fill="#1A1D1F">{m.n}</text>
                <text x={c.x} y={c.y + r * 0.62} fontSize={r * 0.42} textAnchor="middle" fill="#1A1D1F">{m.sheet}</text>
              </>
            ) : (
              <text x={c.x} y={c.y + r * 0.36} fontSize={r * 1.05} textAnchor="middle" fontWeight={700} fill="#1A1D1F">
                {m.n}
              </text>
            )}
          </g>
        );
      })}
      {print && room && (() => {
        // Room name and ceiling height, near the middle of the floor and clear of the elevation markers.
        const pts = shape.inner;
        const mx = pts.reduce((n, p) => n + p.x, 0) / Math.max(1, pts.length);
        const my = pts.reduce((n, p) => n + p.y, 0) / Math.max(1, pts.length);
        const B = shape.bounds;
        const centers = [
          ...(marks ?? []).map((m) => markerCenter(m.wallId)).filter((c): c is { x: number; y: number } => !!c),
          // on the MEP plan, the lights and other symbols out in the room
          ...(mep?.items ?? []).filter((m) => !m.wall).map((m) => ({ x: m.x, y: m.y })),
          ...(mep?.items ?? []).flatMap((m) => {
            const f = m.wall ? frames.get(m.wall) : null;
            return f ? [pointOn(f, m.offset, 6)] : [];
          }),
          // the section cut's bubble and its arrow
          ...(cut && frames.get(cut.run) && print ? (() => {
            const f = frames.get(cut.run)!;
            const r = print.scale * 0.3125;
            const depth = Math.max(24, ...design.items.filter((i) => i.run === cut.run && i.offset <= cut.s && cut.s <= i.offset + i.width).map((i) => i.depth));
            return [pointOn(f, cut.s, depth + r * 1.6), pointOn(f, cut.s + r * 1.5, depth + r * 1.6)];
          })() : []),
        ];
        const options = [0, 0.12, -0.12, 0.18, -0.18, 0.24, -0.24, 0.3, -0.3].flatMap((fy) => [0, 0.2, -0.2].map((fx) => ({ x: mx + fx * (B.x1 - B.x0), y: my + fy * (B.y1 - B.y0) })));
        const rects = design.islands.filter((i) => design.items.some((x) => x.run === i.id)).map((i) => islandRect(design, i));
        const toRect = (p: { x: number; y: number }, q: { x0: number; y0: number; x1: number; y1: number }) =>
          Math.hypot(Math.max(q.x0 - p.x, 0, p.x - q.x1), Math.max(q.y0 - p.y, 0, p.y - q.y1));
        // the finish symbol is large: it also keeps clear of the counters and the backsplash tags along the walls
        const fromWalls = (p: { x: number; y: number }) => Math.min(...shape.walls.map((w) => {
          const s0 = Math.max(0, Math.min(w.length, (p.x - w.origin.x) * w.u.x + (p.y - w.origin.y) * w.u.y));
          return Math.hypot(p.x - (w.origin.x + w.u.x * s0), p.y - (w.origin.y + w.u.y * s0));
        }));
        // the finish symbol keeps clear of every cabinet, counter and appliance, and a little off the walls
        const pieces = finish ? [...design.items.map((it) => { const f = frames.get(it.run); return f ? itemRect(it, f) : null; }).filter((r): r is NonNullable<typeof r> => !!r),
          ...counterOutlines(design, frames).map((q) => ({ x0: Math.min(...q.map((v) => v.x)), y0: Math.min(...q.map((v) => v.y)), x1: Math.max(...q.map((v) => v.x)), y1: Math.max(...q.map((v) => v.y)) }))] : [];
        const clear = (p: { x: number; y: number }) => Math.min(Infinity, ...centers.map((c) => Math.hypot(c.x - p.x, c.y - p.y)), ...rects.map((q) => toRect(p, q) * 1.6),
          ...pieces.map((q) => toRect(p, q) * 1.6), ...(finish ? [fromWalls(p) * 1.6] : []));
        // the finish symbol looks over the whole floor, every 6", for the most open spot (inside the room)
        const grid: { x: number; y: number }[] = [];
        if (finish) for (let y = B.y0; y <= B.y1; y += 6) for (let x = B.x0; x <= B.x1; x += 6) if (insideRoom(design.room, { x, y })) grid.push({ x, y });
        const pool = finish && grid.length ? grid : options;
        // for the finish symbol, every part of it (the cross, the ceiling and base boxes, the name under it) has to be clear
        const fb = fs * 2.1;
        const score = (p: { x: number; y: number }) => finish
          ? Math.min(...[[0, 0], [0, -2.6], [0, 2.6], [0, 4.6], [-1.6, 0], [1.6, 0], [-1.6, 4.6], [1.6, 4.6]].map(([dx, dy]) => clear({ x: p.x + dx * fb, y: p.y + dy * fb })))
          : clear(p);
        const best = pool.reduce((a, b) => (score(b) > score(a) + 0.01 ? b : a), pool[0]);
        const cx = best.x;
        const cy = best.y;
        if (finish) {
          // the finish symbol takes the room's spot; the name and ceiling height go under it
          const b = fs * 2.1;
          const below = cy + (finish.data.uses.base ? 3.6 : 2.4) * b;
          return (
            <g>
              <FinishCross design={design} at={{ x: cx, y: cy }} b={b} keys={finish.keys} uses={finish.data.uses} />
              <text x={cx} y={below} fontSize={fs * 1.25} textAnchor="middle" fontWeight={700} fill="#1A1D1F" letterSpacing={fs * 0.06}>{room.name.toUpperCase()}</text>
              <text x={cx} y={below + fs * 1.5} fontSize={fs} textAnchor="middle" fill="#1A1D1F">{room.ceiling}</text>
              {finish.keys.backsplash && <BacksplashTags design={design} b={b} keyText={finish.keys.backsplash} counterThick={finish.counterThick} />}
            </g>
          );
        }
        return (
          <g>
            <text x={cx} y={cy} fontSize={fs * 1.25} textAnchor="middle" fontWeight={700} fill="#1A1D1F" letterSpacing={fs * 0.06}>{room.name.toUpperCase()}</text>
            <text x={cx} y={cy + fs * 1.5} fontSize={fs} textAnchor="middle" fill="#1A1D1F">{room.ceiling}</text>
          </g>
        );
      })()}
      {!print && onTargetDown && (design.partitions ?? []).filter((p) => isSelected(p.id)).flatMap((p) => [["end0", p.x0, p.y0], ["end1", p.x1, p.y1]].map(([kind, x, y]) => (
        <circle key={`${p.id}-${kind}`} cx={x as number} cy={y as number} r={fs * 0.75} fill="#FFFFFF" stroke={SELECT} strokeWidth={0.8} onPointerDown={down({ kind: kind as "end0" | "end1", id: p.id })} style={{ cursor: "crosshair" }} />
      )))}
      {!print && onTargetDown && design.items.map((it) => {
        const f = frames.get(it.run), fc = tubFaucetAt(it);
        if (!f || !fc) return null;
        const p = pointOn(f, fc.s, fc.t);
        const on = isSelected(it.id);
        return <circle key={`faucet-${it.id}`} cx={p.x} cy={p.y} r={Math.max(3.2, fs * 0.8)} fill={on ? SELECT : "#FFFFFF"} fillOpacity={on ? 0.25 : 0} stroke={on ? SELECT : "none"} strokeWidth={0.8} onPointerDown={down({ kind: "faucet", id: it.id })} style={{ cursor: "move" }}><title>Drag the faucet</title></circle>;
      })}
      {!!notes?.length && <NotesLayer notes={notes} fs={fs} isSelected={isSelected} down={onTargetDown ? down : undefined} />}
      {box && (
        <rect
          x={Math.min(box.x0, box.x1)}
          y={Math.min(box.y0, box.y1)}
          width={Math.abs(box.x1 - box.x0)}
          height={Math.abs(box.y1 - box.y0)}
          fill={SELECT}
          fillOpacity={0.08}
          stroke={SELECT}
          strokeWidth={0.6}
          strokeDasharray="2 1.2"
          style={{ pointerEvents: "none" }}
        />
      )}
      {overlay}
    </svg>
  );
}
