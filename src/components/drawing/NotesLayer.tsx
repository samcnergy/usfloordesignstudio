// Notes on the plan, as on a construction drawing: a numbered bubble with an
// arrow to what it is about (its text is in the column beside the plan), words
// on the drawing, and measured lines.

import type { PointerEvent as ReactPointerEvent } from "react";
import { pointsAttr } from "@/lib/geometry";
import type { PlanNote } from "@/lib/types";
import type { DrawTarget } from "./ElevationView";
import { DimAligned } from "./dims";
import { SELECT } from "./paint";

const INK = "#1A1D1F";

export function NotesLayer({ notes, fs, isSelected, down }: {
  notes: PlanNote[]; fs: number; isSelected: (id: string) => boolean;
  down?: (t: DrawTarget) => (e: ReactPointerEvent<SVGElement>) => void;
}) {
  const r = fs * 1.05;
  const keys = notes.filter((n) => n.kind === "key");
  const grip = (id: string, kind: "tip" | "end0", x: number, y: number) => (
    <circle cx={x} cy={y} r={fs * 0.6} fill="#FFFFFF" stroke={SELECT} strokeWidth={0.6} onPointerDown={down?.({ kind, id })} style={{ cursor: "crosshair" }} />
  );
  return (
    <g>
      {notes.map((n) => {
        const no = keys.indexOf(n) + 1;
        if (n.x === undefined || n.y === undefined) return null;
        const { x, y } = n;
        const on = isSelected(n.id);
        const hold = { onPointerDown: down?.({ kind: "note", id: n.id }), style: { cursor: down ? "grab" : undefined } };
        const len = n.tx === undefined || n.ty === undefined ? 0 : Math.hypot(n.tx - x, n.ty - y);
        const u = len ? { x: (n.tx! - x) / len, y: (n.ty! - y) / len } : { x: 1, y: 0 };
        if (n.kind === "dim") {
          if (!len) return null;
          const o = { x: u.y, y: -u.x };
          return (
            <g key={n.id}>
              <g {...hold}>
                <line x1={x} y1={y} x2={n.tx} y2={n.ty} stroke={on ? SELECT : "transparent"} strokeOpacity={0.35} strokeWidth={fs} />
                <DimAligned p0={{ x, y }} p1={{ x: n.tx!, y: n.ty! }} o={o} d={0} fs={fs * 0.8} />
              </g>
              {on && down && <>{grip(n.id, "end0", x, y)}{grip(n.id, "tip", n.tx!, n.ty!)}</>}
            </g>
          );
        }
        if (n.kind === "text") {
          const lines = (n.text || (down ? "Note" : "")).split("\n");
          const w = Math.max(...lines.map((l) => l.length)) * fs * 0.52;
          return (
            <g key={n.id} {...hold}>
              <rect x={x - w / 2 - 1} y={y - fs * 0.9} width={w + 2} height={lines.length * fs * 1.2 + 1} fill="transparent" stroke={on ? SELECT : "none"} strokeWidth={0.6} />
              {lines.map((l, i) => <text key={i} x={x} y={y + i * fs * 1.2} fontSize={fs * 0.95} textAnchor="middle" fill={INK} stroke="#FFFFFF" strokeWidth={fs * 0.22} paintOrder="stroke">{l}</text>)}
            </g>
          );
        }
        const from = { x: x + u.x * r, y: y + u.y * r };
        const back = { x: (n.tx ?? x) - u.x * fs * 0.8, y: (n.ty ?? y) - u.y * fs * 0.8 };
        return (
          <g key={n.id}>
            {len > r && (
              <g>
                <line x1={from.x} y1={from.y} x2={back.x} y2={back.y} stroke={INK} strokeWidth={0.4} />
                <polygon points={pointsAttr([{ x: n.tx!, y: n.ty! }, { x: back.x - u.y * fs * 0.25, y: back.y + u.x * fs * 0.25 }, { x: back.x + u.y * fs * 0.25, y: back.y - u.x * fs * 0.25 }])} fill={INK} />
              </g>
            )}
            <g {...hold}>
              <circle cx={x} cy={y} r={r} fill="#FFFFFF" stroke={on ? SELECT : INK} strokeWidth={on ? 1 : 0.5} />
              <text x={x} y={y + fs * 0.36} fontSize={fs} textAnchor="middle" fontWeight={700} fill={INK}>{no}</text>
            </g>
            {on && down && n.tx !== undefined && grip(n.id, "tip", n.tx, n.ty!)}
          </g>
        );
      })}
    </g>
  );
}
