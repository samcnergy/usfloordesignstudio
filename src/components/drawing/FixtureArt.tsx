// Bathroom fixtures as drawings: from above for the plans, and from the front
// for the elevations, the shower sheet and the 3D view. Sizes come from the
// piece; the details inside (bowl, faucet, bench) are typical ones.

import type { ReactNode } from "react";
import type { DesignData, PlacedItem } from "@/lib/types";
import { sinkHost, type RunFrame } from "@/lib/geometry";
import {
  BUILT_WALL, CURB_H, CURB_W, SEAT_DEPTH, SEAT_HEIGHT, hasShower, isFreestandingTub, seatRect, showerFront, showerInside, showerOf, showerSides, sinkCenter, sinkCenters, tubFaucetAt, tiledWalls, type ShowerWall,
} from "@/lib/bath";
import { VANITY_TOP, vanityFronts, vanitySpec } from "@/lib/ready-vanities";

const INK = "#1A1D1F";
const SOFT = "#8A8D90";

/** Local drawing space of a wall or island: x runs along it, y out into the room. */
export const runMatrix = (f: RunFrame) => `matrix(${f.u.x} ${f.u.y} ${f.n.x} ${f.n.y} ${f.origin.x} ${f.origin.y})`;

/** A sink seen from above, centered at x: an oval bowl for a vanity, with its faucet behind. */
export function BasinTop({ x, depth, w = 0.35 }: { x: number; depth: number; w?: number }) {
  const cy = depth * 0.55;
  return (
    <g fill="none" stroke={INK} strokeWidth={w}>
      <ellipse cx={x} cy={cy} rx={8.5} ry={6.2} />
      <circle cx={x} cy={cy} r={0.9} />
      <path d={`M ${x} ${depth * 0.12} V ${cy - 3.4}`} strokeWidth={w * 2} />
    </g>
  );
}

/** The top of a finished vanity from above: its sinks and faucets. */
export function VanityTop({ item, w = 0.35 }: { item: PlacedItem; w?: number }) {
  const { front } = vanitySpec(item.productId);
  const D = item.depth;
  // an apron sink comes through the front edge
  const apron = front.includes("a");
  const y0 = D * 0.27;
  const y1 = apron ? D : D - 3;
  return (
    <g fill="none" stroke={INK} strokeWidth={w}>
      {sinkCenters(item).map((x) => {
        const half = Math.min(apron ? 11 : 9, item.width * 0.36);
        return (
          <g key={x}>
            <rect x={x - half} y={y0} width={half * 2} height={y1 - y0} rx={1.5} />
            <circle cx={x} cy={(y0 + y1) / 2} r={0.9} />
            <path d={`M ${x} ${D * 0.12} V ${y0 + 2}`} strokeWidth={w * 2} />
          </g>
        );
      })}
    </g>
  );
}

/** A finished vanity from the front, at its place on the wall. White fill draws it as lines only. */
export function ReadyVanityFront({ item, fill, ink, Y, faucets = true }: { item: PlacedItem; fill: string; ink: string; Y: (z: number) => number; faucets?: boolean }) {
  const sp = vanitySpec(item.productId);
  const mono = fill === "#FFFFFF";
  const x = item.offset;
  const w = item.width;
  const z0 = item.mountHeight;
  const top = z0 + item.height;
  const under = top - VANITY_TOP;
  const low = z0 + { legs: 5, plinth: 3.5, flush: 1, shelf: item.height * 0.3, none: 0 }[sp.base];
  const rail = 0.75;
  const box = { x: x + rail, w: w - rail * 2, z: low + rail, h: under - low - rail * 1.5 };
  const topFill = mono ? "#FFFFFF" : sp.topHex;
  const line = { stroke: INK, strokeWidth: 0.35 };
  const pull = (cx: number, z: number, up: boolean, k: string) => (up ? <path key={k} d={`M ${cx} ${Y(z)} v 3.5`} /> : <path key={k} d={`M ${cx - 1.75} ${Y(z)} h 3.5`} />);
  return (
    <g>
      {sp.base === "legs" && [x, x + w - 2].map((a) => <rect key={a} x={a} y={Y(low)} width={2} height={low} fill={fill} {...line} />)}
      {(sp.base === "plinth" || sp.base === "flush") && <rect x={x + 0.75} y={Y(low)} width={w - 1.5} height={low} fill={fill} {...line} />}
      {sp.base === "shelf" && (
        <g {...line}>
          <rect x={x} y={Y(low)} width={w} height={low} fill={mono ? "#FFFFFF" : "#00000022"} stroke="none" />
          <rect x={x} y={Y(5)} width={w} height={1.75} fill={fill} />
          {[x, x + w - 2].map((a) => <rect key={a} x={a} y={Y(low)} width={2} height={low} fill={fill} />)}
        </g>
      )}
      <rect x={x} y={Y(under)} width={w} height={under - low} fill={fill} {...line} />
      {vanityFronts(sp.front).map((f, i) => {
        const a = box.x + f.x0 * box.w + 0.2;
        const b = box.x + f.x1 * box.w - 0.2;
        const lo = box.z + f.y0 * box.h + 0.2;
        const hi = box.z + f.y1 * box.h - 0.2;
        const mid = (a + b) / 2;
        // an apron sink's front, up through the top
        if (f.kind === "apron") return <rect key={i} x={a} y={Y(top)} width={b - a} height={top - lo} fill={mono ? "#FFFFFF" : "#FBFBFA"} {...line} />;
        return (
          <g key={i} fill="none" stroke={ink} strokeWidth={0.3}>
            <rect x={a} y={Y(hi)} width={b - a} height={hi - lo} />
            {f.kind === "pair" && <path d={`M ${mid} ${Y(hi)} V ${Y(lo)}`} />}
            <g strokeWidth={0.8}>
              {f.kind === "drawer" && pull(mid, hi - Math.min(2, (hi - lo) / 2), false, "d")}
              {f.kind === "door" && pull(b - 1.5, hi - 1.5, true, "l")}
              {f.kind === "pair" && [pull(mid - 1.2, hi - 1.5, true, "a"), pull(mid + 1.2, hi - 1.5, true, "b")]}
            </g>
          </g>
        );
      })}
      {/* the top, broken where an apron sink stands in it */}
      {(() => {
        const cuts = vanityFronts(sp.front).filter((f) => f.kind === "apron").map((f) => [box.x + f.x0 * box.w + 0.2, box.x + f.x1 * box.w - 0.2]);
        const edges = [x, ...cuts.flat(), x + w];
        return Array.from({ length: edges.length / 2 }, (_, i) => <rect key={i} x={edges[i * 2]} y={Y(top)} width={Math.max(0, edges[i * 2 + 1] - edges[i * 2])} height={VANITY_TOP} fill={topFill} {...line} />);
      })()}
      {faucets && sinkCenters(item).map((c) => <path key={c} d={`M ${c} ${Y(top)} v -6 m -2.5 0 h 5`} fill="none" stroke="#6A6E72" strokeWidth={0.9} strokeLinecap="round" />)}
    </g>
  );
}

/** A tub from above, inside its rectangle. */
export function TubTop({ x, y, w, d, drain, free }: { x: number; y: number; w: number; d: number; drain: "left" | "right"; free: boolean }) {
  const m = 2.5;
  const r = free ? (d - 2 * m) / 2 : 5;
  const dx = drain === "left" ? x + m + 6 : x + w - m - 6;
  return (
    <g fill="none" stroke={INK} strokeWidth={0.35}>
      <rect x={x + m} y={y + m} width={Math.max(1, w - 2 * m)} height={Math.max(1, d - 2 * m)} rx={r} />
      <circle cx={dx} cy={y + d / 2} r={1.2} />
    </g>
  );
}

export function ToiletTop({ x, d }: { x: number; d: number }) {
  const bowl = d - 8;
  return (
    <g fill="#FFFFFF" stroke={INK} strokeWidth={0.35}>
      <rect x={x - 9} y={0.6} width={18} height={7.6} rx={1} />
      <ellipse cx={x} cy={8.2 + bowl / 2} rx={7.2} ry={bowl / 2} />
      <ellipse cx={x} cy={8.6 + bowl / 2} rx={5} ry={Math.max(1, bowl / 2 - 2.6)} fill="none" />
    </g>
  );
}

/** The floor of a shower from above: slope lines to the drain, the bench, the curb. Local to the shower: 0,0 is its back left. */
export function ShowerFloor({ design, item }: { design: DesignData; item: PlacedItem }) {
  const sp = showerOf(item);
  const r = showerInside(design, item);
  const front = item.depth - (sp.curb ? CURB_W : 0);
  const seat = seatRect(design, item);
  const c = { x: (r.s0 + r.s1) / 2, y: front / 2 };
  return (
    <g fill="none" stroke={INK} strokeWidth={0.3}>
      {sp.drain === "center" ? (
        <>
          <path d={`M ${r.s0} 0 L ${c.x} ${c.y} L ${r.s1} 0 M ${r.s0} ${front} L ${c.x} ${c.y} L ${r.s1} ${front}`} stroke={SOFT} strokeWidth={0.2} />
          <circle cx={c.x} cy={c.y} r={2} fill="#FFFFFF" />
          <circle cx={c.x} cy={c.y} r={1.1} />
        </>
      ) : (
        <rect x={r.s0 + 3} y={sp.seat === "back" ? SEAT_DEPTH + 1.5 : 1.5} width={Math.max(4, r.s1 - r.s0 - 6)} height={2.6} fill="#FFFFFF" />
      )}
      {sp.curb && <path d={`M ${r.s0} ${front} H ${r.s1}`} />}
      {seat && <rect x={seat.s0} y={seat.t0} width={seat.s1 - seat.s0} height={seat.t1 - seat.t0} fill="#FFFFFF" />}
    </g>
  );
}

/** The shower head, valve, niche and glass from above. Local to the shower or tub. */
function ShowerParts({ design, item }: { design: DesignData; item: PlacedItem }) {
  const sp = showerOf(item);
  const sides = showerSides(design, item);
  const r = showerInside(design, item);
  const f = showerFront(design, item);
  const gt = item.depth - (item.style === "shower" ? CURB_W / 2 : 2);
  const y = item.depth / 2;
  const left = item.hinge === "left";
  const head = sp.plumbing === "back" ? { x0: (r.s0 + r.s1) / 2, y0: 0, x: (r.s0 + r.s1) / 2, y: 9 } : sp.plumbing === "left" ? { x0: r.s0, y0: y, x: r.s0 + 9, y } : { x0: r.s1, y0: y, x: r.s1 - 9, y };
  const n = sp.niche;
  const [e0, e1] = f.entry;
  const leaf = e1 - e0;
  return (
    <g fill="none" stroke={INK} strokeWidth={0.35}>
      {sides.left === "wall" && <rect x={0} y={0} width={BUILT_WALL} height={item.depth} fill="#33363A" />}
      {sides.right === "wall" && <rect x={item.width - BUILT_WALL} y={0} width={BUILT_WALL} height={item.depth} fill="#33363A" />}
      <path d={`M ${head.x0} ${head.y0} L ${head.x} ${head.y}`} strokeWidth={0.5} />
      <circle cx={head.x} cy={head.y} r={3} fill="#FFFFFF" />
      <circle cx={head.x} cy={head.y} r={1} />
      {n && (n.wall === "back"
        ? <rect x={(r.s0 + r.s1) / 2 - n.width / 2} y={0} width={n.width} height={1} fill={SOFT} />
        : <rect x={n.wall === "left" ? r.s0 : r.s1 - 1} y={y - n.width / 2} width={1} height={n.width} fill={SOFT} />)}
      {sides.left === "glass" && <path d={`M 0.5 0 V ${gt}`} strokeWidth={0.8} />}
      {sides.right === "glass" && <path d={`M ${item.width - 0.5} 0 V ${gt}`} strokeWidth={0.8} />}
      {f.fixed && <path d={`M ${f.fixed[0]} ${gt} H ${f.fixed[1]}`} strokeWidth={0.8} />}
      {sp.entry === "curtain" && <path d={`M ${e0} ${gt} H ${e1}`} strokeDasharray="2 1.4" />}
      {sp.entry === "sliding" && <path d={`M ${e0} ${gt - 0.7} H ${(e0 + e1) / 2 + 1.5} M ${(e0 + e1) / 2 - 1.5} ${gt + 0.7} H ${e1}`} strokeWidth={0.7} />}
      {sp.entry === "door" && (
        <>
          <path d={`M ${left ? e0 : e1} ${gt} v ${leaf}`} strokeWidth={0.7} />
          <path d={`M ${left ? e0 : e1} ${gt + leaf} A ${leaf} ${leaf} 0 0 ${left ? 0 : 1} ${left ? e1 : e0} ${gt}`} strokeWidth={0.25} strokeDasharray="1.5 1" />
        </>
      )}
    </g>
  );
}

/** A tub faucet from above: its base, and the spout reaching over the rim. */
function TubFaucetTop({ item }: { item: PlacedItem }) {
  const f = tubFaucetAt(item);
  if (!f) return null;
  const c = { x: item.offset + item.width / 2, y: item.depth / 2 };
  const d = Math.hypot(c.x - f.s, c.y - f.t) || 1;
  const reach = f.mount === "wall" ? 9 : 8;
  return (
    <g stroke={INK} strokeWidth={0.35} fill="#FFFFFF">
      <path d={`M ${f.s} ${f.t} L ${f.s + ((c.x - f.s) / d) * reach} ${f.t + ((c.y - f.t) / d) * reach}`} strokeWidth={1} />
      <circle cx={f.s} cy={f.t} r={1.8} />
    </g>
  );
}

/** What goes inside a fixture's outline on the plan, or a vanity's sink. Null when there is nothing to add. */
export function FixturePlan({ design, item, frame }: { design: DesignData; item: PlacedItem; frame: RunFrame }): ReactNode {
  const x = item.offset;
  const c = x + item.width / 2;
  let art: ReactNode = null;
  if (item.style === "sink") art = (
    <>
      <rect x={x + 0.5} y={0.5} width={item.width - 1} height={item.depth - 1} rx={2.5} fill="#FFFFFF" stroke={INK} strokeWidth={0.35} />
      <BasinTop x={c} depth={item.depth} />
    </>
  );
  else if (item.style === "toilet") art = <ToiletTop x={c} d={item.depth} />;
  else if (item.style === "pedestal_sink" || (item.category === "vanity" && sinkCenter(item) !== null)) art = <BasinTop x={sinkCenter(item) ?? c} depth={item.depth} />;
  else if (item.style === "ready_vanity") art = <VanityTop item={item} />;
  else if (item.style === "bathtub") {
    art = (
      <>
        <TubTop x={x} y={0} w={item.width} d={item.depth} drain={item.shower?.plumbing === "right" ? "right" : "left"} free={isFreestandingTub(item)} />
        {item.shower && <g transform={`translate(${x} 0)`}><ShowerParts design={design} item={item} /></g>}
        <TubFaucetTop item={item} />
      </>
    );
  } else if (item.style === "shower") {
    art = <g transform={`translate(${x} 0)`}><ShowerFloor design={design} item={item} /><ShowerParts design={design} item={item} /></g>;
  }
  return art ? <g transform={runMatrix(frame)} style={{ pointerEvents: "none" }}>{art}</g> : null;
}

/**
 * One wall inside a shower or over a tub, seen from inside it: the tile, the
 * niche, the head and valve, and the bench and curb where they meet the wall.
 * x runs left to right as you face the wall, from 0 to the wall's length.
 */
export function ShowerWallArt({ design, item, wall, Y, grid = true, fill = "#FFFFFF" }: { design: DesignData; item: PlacedItem; wall: ShowerWall; Y: (z: number) => number; grid?: boolean; fill?: string }) {
  const sp = showerOf(item);
  const L = wall === "back" ? item.width : item.depth;
  const t = tiledWalls(design, item).find((w) => w.wall === wall);
  const top = t?.z1 ?? item.height;
  const z0 = item.style === "bathtub" ? item.height : 0;
  // facing the left wall the way in is at your left; facing the right wall it is at your right
  const out = (d: number) => (wall === "left" ? L - d : d);
  const mid = L / 2;
  const n = sp.niche && sp.niche.wall === wall ? sp.niche : null;
  const seat = item.style === "shower" ? sp.seat : "none";
  const lines: ReactNode[] = [];
  if (grid) {
    for (let z = z0 + 12; z < top - 0.5; z += 12) lines.push(<line key={`h${z}`} x1={0} x2={L} y1={Y(z)} y2={Y(z)} />);
    for (let x = 24; x < L - 0.5; x += 24) lines.push(<line key={`v${x}`} x1={x} x2={x} y1={Y(z0)} y2={Y(top)} />);
  }
  return (
    <g>
      {t && <rect x={0} y={Y(top)} width={L} height={top - z0} fill={fill} stroke={INK} strokeWidth={0.35} />}
      {t && <g stroke="#B9BBBD" strokeWidth={0.15}>{lines}</g>}
      {n && (
        <g fill="#EDEDEA" stroke={INK} strokeWidth={0.35}>
          <rect x={mid - n.width / 2} y={Y(n.bottom + n.height)} width={n.width} height={n.height} />
          <rect x={mid - n.width / 2 + 1} y={Y(n.bottom + n.height - 1)} width={Math.max(0.5, n.width - 2)} height={Math.max(0.5, n.height - 2)} fill="none" strokeWidth={0.2} />
        </g>
      )}
      {sp.plumbing === wall && (
        <g fill="#FFFFFF" stroke={INK} strokeWidth={0.4}>
          <circle cx={mid} cy={Y(sp.headHeight)} r={0.9} />
          <path d={`M ${mid - 3.5} ${Y(sp.headHeight - 5)} H ${mid + 3.5} L ${mid + 1} ${Y(sp.headHeight - 2.5)} H ${mid - 1} Z`} />
          <circle cx={mid} cy={Y(sp.valveHeight)} r={3} />
          <path d={`M ${mid} ${Y(sp.valveHeight)} v -3.8`} strokeWidth={0.8} />
          {item.style === "bathtub" && <rect x={mid - 1} y={Y(item.height + 6)} width={2} height={2.4} />}
          {sp.handShower && (
            <g fill="none">
              <path d={`M ${mid + 8} ${Y(72)} V ${Y(48)}`} strokeWidth={0.7} />
              <circle cx={mid + 8} cy={Y(68)} r={1.7} fill="#FFFFFF" />
              <path d={`M ${mid + 8} ${Y(66)} C ${mid + 14} ${Y(44)} ${mid + 6} ${Y(36)} ${mid + 3} ${Y(sp.valveHeight)}`} strokeWidth={0.3} />
            </g>
          )}
        </g>
      )}
      {seat === wall && <rect x={wall === "left" && sp.curb ? CURB_W : 0} y={Y(SEAT_HEIGHT)} width={wall === "back" ? L : L - (sp.curb ? CURB_W : 0)} height={SEAT_HEIGHT} fill="#FFFFFF" stroke={INK} strokeWidth={0.4} />}
      {/* a bench on the next wall, cut through where it meets this one */}
      {wall === "back" && (seat === "left" || seat === "right") && <rect x={seat === "left" ? 0 : L - SEAT_DEPTH} y={Y(SEAT_HEIGHT)} width={SEAT_DEPTH} height={SEAT_HEIGHT} fill="#E4E2DC" stroke={INK} strokeWidth={0.4} />}
      {wall !== "back" && seat === "back" && <rect x={Math.min(out(0), out(SEAT_DEPTH))} y={Y(SEAT_HEIGHT)} width={SEAT_DEPTH} height={SEAT_HEIGHT} fill="#E4E2DC" stroke={INK} strokeWidth={0.4} />}
      {wall !== "back" && sp.curb && item.style === "shower" && <rect x={Math.min(out(L), out(L - CURB_W))} y={Y(CURB_H)} width={CURB_W} height={CURB_H} fill="#E4E2DC" stroke={INK} strokeWidth={0.4} />}
      {item.style === "bathtub" && <rect x={0} y={Y(item.height)} width={L} height={item.height} fill="#FFFFFF" stroke={INK} strokeWidth={0.4} />}
    </g>
  );
}

/** The glass or curtain across the front, drawn lightly so what is behind it shows. */
export function ShowerFrontGlass({ design, item, Y }: { design: DesignData; item: PlacedItem; Y: (z: number) => number }) {
  const sp = showerOf(item);
  const f = showerFront(design, item);
  const z0 = item.style === "bathtub" ? item.height : sp.curb ? CURB_H : 0;
  const z1 = item.style === "bathtub" ? 78 : item.height;
  const [e0, e1] = f.entry;
  const handleX = item.hinge === "left" ? e1 - 2.5 : e0 + 2.5;
  if (sp.entry === "curtain") return <path d={`M ${f.s0} ${Y(z1)} H ${f.s1}`} stroke={INK} strokeWidth={0.9} fill="none" />;
  const pane = (a: number, b: number, k: string) => <rect key={k} x={a} y={Y(z1)} width={b - a} height={z1 - z0} />;
  const m = (e0 + e1) / 2;
  return (
    <g fill="none" stroke={INK} strokeWidth={0.5}>
      {f.fixed && pane(f.fixed[0], f.fixed[1], "fixed")}
      {sp.entry === "door" && <>{pane(e0, e1, "door")}<path d={`M ${handleX} ${Y(36)} V ${Y(48)}`} strokeWidth={0.9} /></>}
      {sp.entry === "sliding" && <>{pane(e0, m + 1.5, "s1")}{pane(m - 1.5, e1, "s2")}</>}
    </g>
  );
}

/** A bathroom fixture from the front. Local x starts at the piece's left end; Y takes heights above the floor. */
export function FixtureFront({ item, design, Y }: { item: PlacedItem; design?: DesignData; Y: (z: number) => number }) {
  const w = item.width;
  const h = item.height;
  const c = w / 2;
  const line = { stroke: INK, strokeWidth: 0.35 };
  let art: ReactNode = <rect x={0} y={Y(item.mountHeight + h)} width={w} height={h} fill="#FFFFFF" {...line} />;
  if (item.style === "toilet") {
    art = (
      <g fill="#FFFFFF" {...line}>
        <rect x={c - 9} y={Y(h - 1)} width={18} height={h - 17} rx={1} />
        <rect x={c - 9.5} y={Y(h)} width={19} height={1.4} rx={0.5} />
        <path d={`M ${c - 4.5} ${Y(0)} L ${c - 5} ${Y(6)} Q ${c - 7.5} ${Y(10)} ${c - 7.5} ${Y(15)} H ${c + 7.5} Q ${c + 7.5} ${Y(10)} ${c + 5} ${Y(6)} L ${c + 4.5} ${Y(0)} Z`} />
        <rect x={c - 7.8} y={Y(17)} width={15.6} height={2} rx={0.9} />
      </g>
    );
  } else if (item.style === "pedestal_sink") {
    art = (
      <g fill="#FFFFFF" {...line}>
        <path d={`M ${c - 4} ${Y(0)} L ${c - 3} ${Y(h - 8)} H ${c + 3} L ${c + 4} ${Y(0)} Z`} />
        <path d={`M 0 ${Y(h)} H ${w} L ${w - 4} ${Y(h - 7)} Q ${c} ${Y(h - 10)} 4 ${Y(h - 7)} Z`} />
        <path d={`M ${c} ${Y(h)} V ${Y(h + 6)}`} strokeWidth={1} />
      </g>
    );
  } else if (item.style === "sink") {
    // set in a cabinet only its faucet shows; hung on the wall, the bowl does
    const top = item.mountHeight + h;
    const faucet = <path d={`M ${c} ${Y(top + 1.5)} v -6 m -2.5 0 h 5`} fill="none" stroke="#6A6E72" strokeWidth={0.9} strokeLinecap="round" />;
    art = design && sinkHost(design, item) ? faucet : (
      <g fill="#FFFFFF" {...line}>
        <path d={`M 0 ${Y(top)} H ${w} L ${w - 3} ${Y(item.mountHeight)} H 3 Z`} />
        <path d={`M ${c - 1.2} ${Y(item.mountHeight)} V ${Y(item.mountHeight - 8)} H ${c + 1.2} V ${Y(item.mountHeight)}`} />
        {faucet}
      </g>
    );
  } else if (item.style === "mirror") {
    const z = item.mountHeight;
    art = (
      <g {...line}>
        <rect x={0} y={Y(z + h)} width={w} height={h} fill="#EEF3F5" />
        <path d={`M ${w * 0.3} ${Y(z + h * 0.55)} L ${w * 0.5} ${Y(z + h * 0.85)} M ${w * 0.42} ${Y(z + h * 0.5)} L ${w * 0.6} ${Y(z + h * 0.77)}`} strokeWidth={0.2} fill="none" />
      </g>
    );
  } else if (item.style === "bathtub" && isFreestandingTub(item)) {
    art = <path d={`M 0 ${Y(h)} H ${w} Q ${w - 1} ${Y(h * 0.3)} ${w - 7} ${Y(0)} H 7 Q 1 ${Y(h * 0.3)} 0 ${Y(h)} Z`} fill="#FFFFFF" {...line} />;
  } else if (item.style === "bathtub") {
    art = (
      <g fill="#FFFFFF" {...line}>
        <rect x={0} y={Y(h)} width={w} height={h} />
        <line x1={0} x2={w} y1={Y(h - 2)} y2={Y(h - 2)} />
      </g>
    );
  }
  if (design && hasShower(item)) {
    const sp = showerOf(item);
    return (
      <g transform={`translate(${item.offset} 0)`}>
        <ShowerWallArt design={design} item={item} wall="back" Y={Y} />
        {item.style === "shower" && sp.curb && <rect x={0} y={Y(CURB_H)} width={w} height={CURB_H} fill="#FFFFFF" {...line} />}
        <ShowerFrontGlass design={design} item={item} Y={Y} />
      </g>
    );
  }
  const fc = tubFaucetAt(item);
  if (fc) {
    const x = fc.s - item.offset;
    const z0 = fc.mount === "floor" ? 0 : h;
    const top = fc.mount === "floor" ? h + 12 : h + 6;
    const dir = x > c ? -1 : 1;
    return (
      <g transform={`translate(${item.offset} 0)`}>
        {art}
        <path d={`M ${x} ${Y(z0)} V ${Y(top)} H ${x + dir * 7} v 2`} fill="none" stroke="#6A6E72" strokeWidth={1.1} strokeLinejoin="round" />
        {fc.mount === "floor" && <path d={`M ${x - 2.2} ${Y(0)} h 4.4`} stroke={INK} strokeWidth={0.6} />}
      </g>
    );
  }
  return <g transform={`translate(${item.offset} 0)`}>{art}</g>;
}
