"use client";

// The pencil in the top view: a wall inside the room, or a measured line. Press
// and pull, or click both ends, or type the length and press Enter.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { wallEnd, wallStart, PARTITION_THICKNESS } from "@/lib/free";
import { nearestWall, pointsAttr, type Vec } from "@/lib/geometry";
import type { DesignData } from "@/lib/types";
import { fmtIn, parseLength } from "@/lib/units";

const RED = "#D03238";

export function Pencil({ design, kind, fs, onDone, onCancel }: {
  design: DesignData; kind: "wall" | "dim"; fs: number;
  onDone: (a: Vec, b: Vec) => void; onCancel: () => void;
}) {
  const [from, setFrom] = useState<Vec | null>(null);
  const [mouse, setMouse] = useState<Vec | null>(null);
  const [free, setFree] = useState(false);
  const [typed, setTyped] = useState("");
  const pressed = useRef<{ x: number; y: number } | null>(null);
  const tol = fs * 1.2;
  const length = typed ? parseLength(typed) : null;
  const start = from ?? (mouse && wallStart(design, mouse, tol));
  const endFor = (a: Vec, m: Vec, shift: boolean) => wallEnd(design, a, m, { length: length && length >= 1 ? length : null, free: shift, tol });
  const end = from && mouse ? endFor(from, mouse, free) : null;

  const finish = (a: Vec, b: Vec) => {
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1) return;
    setFrom(null);
    setTyped("");
    onDone(a, b);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (typed) setTyped("");
        else if (from) setFrom(null);
        else onCancel();
      } else if (from && e.key === "Enter" && end) {
        e.preventDefault();
        finish(from, end);
      } else if (from && e.key === "Backspace") {
        e.preventDefault();
        setTyped((t) => t.slice(0, -1));
      } else if (from && !e.metaKey && !e.ctrlKey && /^[0-9.'"/ -]$/.test(e.key)) {
        e.preventDefault();
        setTyped((t) => t + e.key);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const point = (e: ReactPointerEvent<SVGElement>): Vec => {
    const m = e.currentTarget.ownerSVGElement!.getScreenCTM()!;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const down = (e: ReactPointerEvent<SVGRectElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const p = point(e);
    setMouse(p);
    if (from) {
      finish(from, endFor(from, p, e.shiftKey));
      pressed.current = null;
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pressed.current = p;
    setFrom(wallStart(design, p, tol));
  };
  const up = (e: ReactPointerEvent<SVGRectElement>) => {
    const p = point(e);
    // pulled out in one go; a click only sets the start
    if (from && pressed.current && Math.hypot(p.x - pressed.current.x, p.y - pressed.current.y) > 6) finish(from, endFor(from, p, e.shiftKey));
    pressed.current = null;
  };

  const len = from && end ? Math.hypot(end.x - from.x, end.y - from.y) : 0;
  const u = len ? { x: (end!.x - from!.x) / len, y: (end!.y - from!.y) / len } : { x: 1, y: 0 };
  const h = kind === "wall" ? PARTITION_THICKNESS / 2 : 0.4;
  const snapped = start && !from && nearestWall(design, start, 0.1);
  return (
    <g>
      <rect x={-5000} y={-5000} width={12000} height={12000} fill="transparent" style={{ cursor: "crosshair" }}
        onPointerDown={down} onPointerUp={up} onPointerMove={(e) => { setMouse(point(e)); setFree(e.shiftKey); }} />
      <g style={{ pointerEvents: "none" }}>
        {start && <circle cx={start.x} cy={start.y} r={snapped ? 2.6 : 1.8} fill={RED} />}
        {from && end && len > 0.5 && (
          <>
            <polygon points={pointsAttr([[0, -h], [len, -h], [len, h], [0, h]].map(([s, t]) => ({ x: from.x + u.x * s - u.y * t, y: from.y + u.y * s + u.x * t })))} fill={RED} fillOpacity={0.75} />
            <text x={(from.x + end.x) / 2 + Math.abs(u.y) * fs * 2.6} y={(from.y + end.y) / 2 - Math.abs(u.x) * fs * 1.1} fontSize={fs * 1.3} fontWeight={700} textAnchor="middle" fill={RED} stroke="#FFFFFF" strokeWidth={fs * 0.35} paintOrder="stroke">
              {typed ? `${typed}_` : fmtIn(len)}
            </text>
          </>
        )}
      </g>
    </g>
  );
}
