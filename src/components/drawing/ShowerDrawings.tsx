// The enlarged shower drawings for the printed set: its plan, and each tiled
// wall with the heights that matter to the plumber and the tile setter.

import { showerFront, showerOf, tiledWalls, type ShowerWall } from "@/lib/bath";
import type { DesignData, PlacedItem } from "@/lib/types";
import { fmtIn } from "@/lib/units";
import { FixturePlan, ShowerWallArt } from "./FixtureArt";

/** A dimension with slash ends; along x at `at`, or along y when `vertical`. */
function Dim({ a, b, at, fs, vertical, text }: { a: number; b: number; at: number; fs: number; vertical?: boolean; text?: string }) {
  const p = (s: number, t: number) => (vertical ? { x: t, y: s } : { x: s, y: t });
  const tick = (s: number) => {
    const c = p(s, at);
    return <line key={s} x1={c.x - fs * 0.35} y1={c.y + fs * 0.35} x2={c.x + fs * 0.35} y2={c.y - fs * 0.35} strokeWidth={fs * 0.09} />;
  };
  const p0 = p(a, at), p1 = p(b, at), m = p((a + b) / 2, at);
  return (
    <g stroke="#000" strokeWidth={fs * 0.05}>
      <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} />
      {tick(a)}{tick(b)}
      <text x={m.x} y={m.y - (vertical ? 0 : fs * 0.35)} fontSize={fs} textAnchor="middle" fill="#000" stroke="#FFF" strokeWidth={fs * 0.3} paintOrder="stroke"
        transform={vertical ? `rotate(-90 ${m.x} ${m.y}) translate(0 ${-fs * 0.35})` : undefined}>{text ?? fmtIn(Math.abs(b - a))}</text>
    </g>
  );
}

const FONT = "'Source Sans 3', Helvetica, Arial, sans-serif";
const Sheet = ({ x, y, w, h, k, children }: { x: number; y: number; w: number; h: number; k: number; children: React.ReactNode }) => (
  <svg viewBox={`${x} ${y} ${w} ${h}`} style={{ width: `${w / k}in`, height: `${h / k}in`, display: "block" }} fontFamily={FONT}>{children}</svg>
);

export function ShowerSheetPlan({ design, item, k }: { design: DesignData; item: PlacedItem; k: number }) {
  const fs = k * 0.12;
  const W = item.width, D = item.depth;
  const f = showerFront(design, item);
  const sp = showerOf(item);
  const swing = sp.entry === "door" ? f.clear : 0;
  const local = { ...item, offset: 0 };
  // drawn with its own wall along the top; showerSides still reads the real place, so the art is taken from the real item, moved
  const frame = { id: item.run, kind: "wall" as const, label: "", origin: { x: -item.offset, y: 0 }, u: { x: 1, y: 0 }, n: { x: 0, y: 1 }, length: W };
  return (
    <Sheet x={-fs * 4} y={-fs * 4.5} w={W + fs * 6} h={D + swing + fs * 8.5} k={k}>
      <rect x={-1.5} y={-1.5} width={W + 3} height={1.5} fill="#33363A" />
      <rect x={0} y={0} width={W} height={local.depth} fill="#FFF" stroke="#000" strokeWidth={0.4} />
      <FixturePlan design={design} item={item} frame={frame as unknown as Parameters<typeof FixturePlan>[0]["frame"]} />
      <Dim a={0} b={W} at={-fs * 2} fs={fs} />
      <Dim a={0} b={D} at={-fs * 2} fs={fs} vertical />
      {(sp.entry === "door" || sp.entry === "open") && <Dim a={f.entry[0]} b={f.entry[1]} at={D + swing + fs * 1.8} fs={fs} text={`${fmtIn(f.clear)} CLEAR`} />}
    </Sheet>
  );
}

export function ShowerWallDrawing({ design, item, wall, k }: { design: DesignData; item: PlacedItem; wall: ShowerWall; k: number }) {
  const fs = k * 0.12;
  const sp = showerOf(item);
  const t = tiledWalls(design, item).find((x) => x.wall === wall);
  if (!t) return null;
  const L = t.length;
  const H = design.room.ceiling;
  const Y = (z: number) => H - z;
  const niche = sp.niche?.wall === wall ? sp.niche : null;
  const wet = sp.plumbing === wall;
  const rows: number[] = [];
  if (wet) rows.push(sp.valveHeight, sp.headHeight);
  if (niche) rows.push(niche.bottom, niche.bottom + niche.height);
  return (
    <Sheet x={-fs * 6} y={-fs * 1.5} w={L + fs * 7} h={H + fs * 5} k={k}>
      <line x1={-fs} x2={L + fs} y1={0} y2={0} stroke="#000" strokeWidth={0.5} />
      <line x1={-fs} x2={L + fs} y1={H} y2={H} stroke="#000" strokeWidth={0.9} />
      <ShowerWallArt design={design} item={item} wall={wall} Y={Y} />
      <Dim a={0} b={L} at={H + fs * 2.4} fs={fs} />
      <Dim a={Y(t.z1)} b={Y(0)} at={-fs * 4.4} fs={fs} vertical />
      {[...new Set(rows)].sort((a, b) => a - b).map((z) => (
        <g key={z}>
          <line x1={-fs * 0.9} x2={0} y1={Y(z)} y2={Y(z)} stroke="#000" strokeWidth={fs * 0.05} />
          <text x={-fs} y={Y(z) + fs * 0.35} fontSize={fs * 0.9} textAnchor="end">{fmtIn(z)}</text>
        </g>
      ))}
    </Sheet>
  );
}
