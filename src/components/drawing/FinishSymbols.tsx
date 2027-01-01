"use client";

// Finish plan graphics (K&B drawing standards, Chapter 10): the finish symbol, a
// Greek cross of wall boxes around a screened circle for the floor, with the
// ceiling above and the base below; tags with a leader ending in a dot for the
// backsplash; and the floor pattern.

import { backsplashAreas, isPlank, layDirection, type FinishData, type FinishEntry, type FinishUse } from "@/lib/finishes";
import { pointOn, pointsAttr, roomShape, solidWalls, type Vec } from "@/lib/geometry";
import type { DesignData } from "@/lib/types";

const INK = "#000000";

function Box({ at, b, text }: { at: Vec; b: number; text: string }) {
  return (
    <g>
      <rect x={at.x - b / 2} y={at.y - b / 2} width={b} height={b} fill="#FFFFFF" stroke={INK} strokeWidth={b * 0.05} />
      <text x={at.x} y={at.y + b * 0.13} fontSize={b * 0.34} textAnchor="middle" fill={INK} fontWeight={600}>{text}</text>
    </g>
  );
}

/** The finish symbol for one room. Wall boxes sit on the side of the wall they describe. */
export function FinishCross({ design, at, b, keys, uses }: { design: DesignData; at: Vec; b: number; keys: Partial<Record<FinishUse, string>>; uses: FinishData["uses"] }) {
  const walls = roomShape(design.room).walls;
  // which side of the plan has a wall: up, right, down, left
  const dirs: [Vec, Vec][] = [[{ x: 0, y: -1 }, { x: 0, y: -b }], [{ x: 1, y: 0 }, { x: b, y: 0 }], [{ x: 0, y: 1 }, { x: 0, y: b }], [{ x: -1, y: 0 }, { x: -b, y: 0 }]];
  const wallKey = keys.walls ?? "";
  return (
    <g>
      {dirs.map(([d, off], i) => {
        const has = walls.some((w) => !w.open && -w.n.x * d.x + -w.n.y * d.y > 0.7);
        return <Box key={i} at={{ x: at.x + off.x, y: at.y + off.y }} b={b} text={has ? wallKey : ""} />;
      })}
      {uses.ceiling && (
        <>
          <Box at={{ x: at.x, y: at.y - 2 * b }} b={b} text={keys.ceiling ?? ""} />
          <text x={at.x} y={at.y - 2.65 * b} fontSize={b * 0.28} textAnchor="middle" fill={INK}>CEILING</text>
        </>
      )}
      {uses.base && (
        <>
          <Box at={{ x: at.x, y: at.y + 2 * b }} b={b} text={keys.base ?? ""} />
          <text x={at.x} y={at.y + 2.85 * b} fontSize={b * 0.28} textAnchor="middle" fill={INK}>BASE</text>
        </>
      )}
      {/* the floor: a circle with a screened fill */}
      <circle cx={at.x} cy={at.y} r={b * 0.5} fill="#E6E6E6" stroke={INK} strokeWidth={b * 0.05} />
      <text x={at.x} y={at.y + b * 0.13} fontSize={b * 0.34} textAnchor="middle" fill={INK} fontWeight={700}>{keys.floor ?? ""}</text>
    </g>
  );
}

/** Backsplash tags: a box in front of each counter, with a leader ending in a dot at the wall. */
export function BacksplashTags({ design, b, keyText, counterThick }: { design: DesignData; b: number; keyText: string; counterThick: number }) {
  const walls = solidWalls(design);
  return (
    <g>
      {backsplashAreas(design, counterThick).filter((a) => a.s1 - a.s0 >= b * 2).map((a, i) => {
        const w = walls.find((x) => x.id === a.wall);
        if (!w) return null;
        const s = (a.s0 + a.s1) / 2;
        const depth = Math.max(24, ...design.items.filter((it) => it.run === w.id && it.mountHeight === 0 && it.offset < a.s1 && a.s0 < it.offset + it.width).map((it) => it.depth));
        const box = pointOn(w, s + b * 1.2, depth + b * 1.4);
        const dot = pointOn(w, s, 0.6);
        const edge = pointOn(w, s + b * 1.2, depth + b * 0.9);
        return (
          <g key={i}>
            <line x1={edge.x} y1={edge.y} x2={dot.x} y2={dot.y} stroke={INK} strokeWidth={b * 0.04} />
            <circle cx={dot.x} cy={dot.y} r={b * 0.12} fill={INK} />
            <Box at={box} b={b} text={keyText} />
          </g>
        );
      })}
    </g>
  );
}

/** A joint line that shows on the floor's color: darker on a light floor, lighter on a dark one. */
function jointColor(hex?: string): string {
  const n = /^#[0-9a-f]{6}$/i.test(hex ?? "") ? parseInt(hex!.slice(1), 16) : 0xffffff;
  const c = [n >> 16, (n >> 8) & 255, n & 255];
  const light = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 95;
  return `rgb(${c.map((v) => Math.round(light ? v * 0.5 : v + (255 - v) * 0.5)).join(",")})`;
}

/** The floor pattern: a tile grid, or plank joints with staggered ends, laid the way the finish says. On paper the floor is white and its lines gray. */
export function FloorPattern({ design, entry, clipId, paper }: { design: DesignData; entry: FinishEntry; clipId: string; paper?: boolean }) {
  const { inner, bounds: B } = roomShape(design.room);
  if (!entry.size) return null;
  const across = layDirection(entry) === "horizontal";
  const size = { w: Math.max(0.5, entry.size.w), l: Math.max(0.5, entry.size.l) };
  const short = Math.min(size.w, size.l), long = Math.max(size.w, size.l);
  // a runs along the long side of the plank or tile, b across it
  const [a0, a1, b0, b1] = across ? [B.x0, B.x1, B.y0, B.y1] : [B.y0, B.y1, B.x0, B.x1];
  const line = (a: number, b: number, c: number, d: number) => (across ? `M${a} ${b}L${c} ${d}` : `M${b} ${a}L${d} ${c}`);
  const path: string[] = [];
  const plank = isPlank(entry.material);
  let row = 0;
  for (let b = b0; b <= b1; b += short, row++) {
    path.push(line(a0, b, a1, b));
    // plank ends stagger by a third of a plank
    if (plank) for (let a = a0 + ((row % 3) * long) / 3; a <= a1; a += long) path.push(line(a, b, a, b + short));
  }
  if (!plank) for (let a = a0; a <= a1; a += long) path.push(line(a, b0, a, b1));
  return (
    <>
      <defs><clipPath id={clipId}><polygon points={pointsAttr(inner)} /></clipPath></defs>
      <path d={path.join("")} clipPath={`url(#${clipId})`} fill="none" stroke={paper ? "#77797C" : jointColor(entry.hex)} strokeWidth={paper ? 0.28 : 0.45} />
    </>
  );
}
