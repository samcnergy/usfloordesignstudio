"use client";

// The left menu: everything that can go in a design, in one list. Drag a thing
// onto the drawing, or click it to have it placed.

import { useState, type ReactNode } from "react";
import { MepLegendGlyph } from "@/components/drawing/MepSymbols";
import { FIXTURE_LINE, PICK_NAME } from "@/lib/fixtures";
import { MATERIAL_NAME, type Material } from "@/lib/finishes";
import { MEP_KINDS } from "@/lib/mep";
import { VANITY_LINE, VANITY_SIZES, vanitySize } from "@/lib/ready-vanities";
import type { Catalog, Category, OpeningType, PlanNote, Product, ProductLine } from "@/lib/types";
import { fmtIn } from "@/lib/units";
import { PALETTE, type Preset } from "./MepPanel";
import { MATERIAL_COLORS } from "./SurfaceInspector";

/** What a row of the menu adds. */
export type AddSpec =
  | { t: "product"; id: string }
  | { t: "opening"; type: OpeningType }
  | { t: "mep"; preset: Preset }
  | { t: "finish"; material: Material }
  | { t: "wall" }
  | { t: "island" }
  | { t: "note"; kind: PlanNote["kind"] };
export const DRAG_TYPE = "text/x-add";

const S = { fill: "#FFFFFF", stroke: "currentColor", strokeWidth: 1.3 } as const;
const ART: Record<string, ReactNode> = {
  wall: <path d="M2 10h28v4H2z" fill="currentColor" />,
  door: <g {...S} fill="none"><path d="M2 20h5M27 20h3" strokeWidth={3} /><path d="M7 20V2M7 2a18 18 0 0 1 20 18" /></g>,
  window: <g {...S}><path d="M2 12h5M25 12h5" strokeWidth={5} /><path d="M7 9.5h18v5H7zM7 12h18" /></g>,
  opening: <g {...S} fill="none"><path d="M2 12h7M23 12h7" strokeWidth={5} /><path d="M9 9.5h14M9 14.5h14" strokeDasharray="2 2" strokeWidth={0.8} /></g>,
  "fx-shower-60x36": <g {...S}><path d="M4 3h24v18H4z" /><path d="M4 3l24 18M28 3L4 21" strokeWidth={0.6} /><circle cx={16} cy={12} r={1.8} /></g>,
  "fx-tub-60x32": <g {...S}><path d="M3 4h26v16H3z" /><rect x={5.5} y={6.5} width={21} height={11} rx={5} /><circle cx={9} cy={12} r={1} /></g>,
  "fx-tub-free-60": <g {...S}><ellipse cx={16} cy={12} rx={14} ry={8.5} /><ellipse cx={16} cy={12} rx={11} ry={6} /><circle cx={16} cy={12} r={1} /></g>,
  "fx-toilet": <g {...S}><rect x={8} y={2} width={16} height={6} rx={1} /><ellipse cx={16} cy={15} rx={6} ry={7} /></g>,
  "fx-vanity-36": <path d="M3 5h26v14H3zM3 16.5h26" {...S} />,
  vanity: <g {...S}><path d="M3 5h26v14H3z" /><ellipse cx={16} cy={12.5} rx={6} ry={3.8} /><path d="M16 7v3" /></g>,
  "fx-sink": <g {...S}><rect x={6} y={4} width={20} height={16} rx={3} /><ellipse cx={16} cy={13} rx={7} ry={4.5} /><path d="M16 6v4" /></g>,
  "fx-pedestal": <g {...S}><path d="M5 4h22q0 12-11 15Q5 16 5 4z" /><circle cx={16} cy={10} r={3.5} /></g>,
  "fx-mirror-30": <g {...S}><rect x={8} y={2} width={16} height={20} /><path d="M12 13l5-7M15 16l5-7" strokeWidth={0.8} /></g>,
  island: <path d="M4 6h24v12H4z" {...S} strokeDasharray="3 2" />,
  key: <g {...S}><circle cx={9} cy={8} r={6} /><path d="M13.5 12.5L27 21M27 21l-5-.6M27 21l-2.4-4.4" /><text x={9} y={11} fontSize={8.5} textAnchor="middle" fill="currentColor" stroke="none" fontWeight={700}>1</text></g>,
  text: <text x={16} y={18} fontSize={18} textAnchor="middle" fill="currentColor" fontWeight={700}>T</text>,
  dim: <g {...S} fill="none"><path d="M4 14h24M4 9v10M28 9v10" /><text x={16} y={11} fontSize={7.5} textAnchor="middle" fill="currentColor" stroke="none">{"5'"}</text></g>,
};
const Art = ({ k }: { k: string }) => <svg viewBox="0 0 32 24" width={40} height={30} aria-hidden="true">{ART[k]}</svg>;

const CABINET_GROUPS: [Category, string][] = [["base", "Base cabinets"], ["wall", "Wall cabinets"], ["tall", "Tall cabinets"], ["vanity", "Vanity cabinets"], ["filler", "Fillers"], ["panel", "Panels"], ["accessory", "Order items (not drawn)"]];

export const dimsText = (p: Pick<Product, "width" | "height" | "depth">) =>
  p.width === null ? "" : [p.width, p.height, p.depth].map((v) => (v === null ? "?" : fmtIn(v, false))).join(" x ");

function Group({ title, open, force, children }: { title: string; open?: boolean; force?: boolean; children: ReactNode }) {
  const [on, setOn] = useState(!!open);
  const show = on || !!force;
  return (
    <section className="menu-group">
      <button className="menu-head" aria-expanded={show} onClick={() => setOn((v) => !v)}><span>{title}</span><span aria-hidden="true">{show ? "\u2212" : "+"}</span></button>
      {show && <div className="menu-body">{children}</div>}
    </section>
  );
}

export function ItemMenu({ catalog, lines, lineTitle, lineId, onLine, bath, add, electrical, finishes, room, details }: {
  catalog: Catalog;
  lines: ProductLine[];
  lineTitle: (l: ProductLine) => string;
  lineId: string | null;
  onLine: (id: string) => void;
  bath: boolean;
  add: (s: AddSpec) => void;
  /** Panels shown inside their groups. */
  electrical: ReactNode;
  finishes: ReactNode;
  room: ReactNode;
  details: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [size, setSize] = useState<number | null>(null);
  const q = search.trim().toLowerCase();
  const hit = (s: string) => !q || s.toLowerCase().includes(q);

  const drag = (s: AddSpec) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(s)); e.dataTransfer.effectAllowed = "copy" as const; },
    onClick: () => add(s),
  });
  const tile = (name: string, s: AddSpec, art: ReactNode) => hit(name) && (
    <button key={name} className="menu-tile" title={`${name}: drag it onto the drawing, or click`} {...drag(s)}>{art}<span>{name}</span></button>
  );
  const row = (p: Product, title = p.sku, sub = p.name) => (
    <button key={p.id} className="prod-row" title={p.description ?? p.name} {...drag({ t: "product", id: p.id })} draggable={p.placeable}>
      {p.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.image_url} alt="" className="prod-thumb" loading="lazy" draggable={false} />
      ) : <span className="prod-thumb prod-thumb-empty">{p.sku.slice(0, 3)}</span>}
      <span className="prod-text"><span className="prod-sku">{title}</span><span className="prod-name">{sub}</span></span>
      <span className="prod-dims tabular">{dimsText(p)}</span>
    </button>
  );
  const byOrder = (a: Product, b: Product) => a.sort - b.sort || a.sku.localeCompare(b.sku, undefined, { numeric: true });
  const found = (p: Product) => hit(p.sku) || hit(p.name) || (!!p.description && hit(p.description));
  const own = catalog.products.filter((p) => p.line_id === lineId && found(p)).sort(byOrder);
  const appliances = catalog.products.filter((p) => p.category === "appliance" && found(p)).sort(byOrder);
  const ready = catalog.products.filter((p) => p.line_id === VANITY_LINE && found(p) && (q || !size || vanitySize(p) === size)).sort(byOrder);
  const pick = (id: string) => tile(PICK_NAME[id], { t: "product", id }, <Art k={id} />);
  // a vanity with its sink: the cabinet line's own near 36", else a finished one
  const withSink = catalog.products.filter((p) => p.line_id === lineId && p.category === "vanity" && p.style === "sink_base" && p.width)
    .sort((a, b) => Math.abs(a.width! - 36) - Math.abs(b.width! - 36))[0] ?? catalog.products.find((p) => p.line_id === VANITY_LINE && vanitySize(p) === 36);

  const cabinets = own.length > 0 && (
    <Group key="cab" title="Cabinets" open={!bath} force={!!q}>
      {lines.length > 1 && (
        <select className="input" value={lineId ?? ""} onChange={(e) => onLine(e.target.value)} aria-label="Cabinet line">
          {lines.map((l) => <option key={l.id} value={l.id}>{lineTitle(l)}</option>)}
        </select>
      )}
      {CABINET_GROUPS.map(([cat, name]) => {
        const list = own.filter((p) => p.category === cat);
        return list.length > 0 && <details key={cat} className="menu-sub" open={!!q || undefined}><summary>{name}<span className="muted">{list.length}</span></summary><div className="prod-list">{list.map((p) => row(p))}</div></details>;
      })}
    </Group>
  );
  const tiles = (list: ReactNode[]) => list.some(Boolean) && <div className="menu-tiles">{list}</div>;
  const group = (title: string, list: ReactNode[], open = false, more?: ReactNode) =>
    (list.some(Boolean) || (!q && more)) && <Group key={title} title={title} open={open} force={!!q}>{tiles(list)}{!q && more}</Group>;
  const mep = (titles: string[]) => PALETTE.filter((g) => titles.includes(g.title)).flatMap((g) => g.items.map((k) => {
    const name = k.name ?? MEP_KINDS[k.kind].name;
    return tile(name, { t: "mep", preset: k }, <MepLegendGlyph kind={k.kind} tag={k.tag ?? ""} />);
  }));

  const baths = [
    group("Showers, tubs & toilets", ["fx-shower-60x36", "fx-tub-60x32", "fx-tub-free-60", "fx-toilet"].map(pick), bath),
    <Group key="van" title="Vanities, sinks & mirrors" open={bath} force={!!q}>
      {tiles([withSink && tile("Vanity with sink", { t: "product", id: withSink.id }, <Art k="vanity" />), ...["fx-vanity-36", "fx-sink", "fx-pedestal", "fx-mirror-30"].map(pick)])}
      {ready.length > 0 && (
        <details className="menu-sub" open={!!q || undefined}>
          <summary>Finished vanities<span className="muted">{ready.length}</span></summary>
          {!q && <div className="chips chips-sizes" role="group" aria-label="Vanity width">
            {[null, ...VANITY_SIZES].map((s) => <button key={s ?? "all"} className={`chip chip-size ${size === s ? "chip-on" : ""}`} aria-pressed={size === s} onClick={() => setSize(s)}>{s ? `${s}"` : "All"}</button>)}
          </div>}
          <div className="prod-list">{ready.map((p) => row(p, p.name.split(" vanity, ")[0], p.name.split(" vanity, ")[1]))}</div>
        </details>
      )}
    </Group>,
  ];
  const kitchen = [cabinets, appliances.length > 0 && <Group key="app" title="Appliances" open={!bath} force={!!q}><div className="prod-list">{appliances.map((p) => row(p, p.name, p.sku))}</div></Group>];

  return (
    <div className="menu">
      <input className="input menu-search" type="search" placeholder="Search everything" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search everything" />
      {group("Walls, doors & windows", [
        tile("Wall", { t: "wall" }, <Art k="wall" />),
        tile("Door", { t: "opening", type: "door" }, <Art k="door" />),
        tile("Window", { t: "opening", type: "window" }, <Art k="window" />),
        tile("Doorway", { t: "opening", type: "opening" }, <Art k="opening" />),
        !bath && tile("Island", { t: "island" }, <Art k="island" />),
      ], true)}
      {bath ? [...baths, ...kitchen] : [...kitchen, ...baths]}
      {group("Plugs, switches & lights", mep(["Outlets and plugs", "Switches", "Lights", "Fans, air and safety"]), false, electrical)}
      {group("Plumbing", mep(["Plumbing and gas"]))}
      {group("Tile, flooring & paint", (["tile", "stone", "wood", "vinyl", "laminate", "carpet", "paint"] as Material[]).map((m) =>
        tile(MATERIAL_NAME[m], { t: "finish", material: m }, <span className="menu-swatch" style={{ background: MATERIAL_COLORS[m][m === "paint" ? 5 : 1][1] }} />)), false, finishes)}
      {group("Notes & measurements", [
        tile("Numbered note", { t: "note", kind: "key" }, <Art k="key" />),
        tile("Words on the plan", { t: "note", kind: "text" }, <Art k="text" />),
        tile("Measurement", { t: "note", kind: "dim" }, <Art k="dim" />),
      ])}
      {!q && <Group title="Room">{room}</Group>}
      {!q && <Group title="Customer & print">{details}</Group>}
    </div>
  );
}
export const isDrawnLine = (id: string) => id !== FIXTURE_LINE && id !== VANITY_LINE;
