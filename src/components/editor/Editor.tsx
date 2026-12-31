"use client";

// The kitchen designer. Left: room, cabinets, doors and windows, photos.
// Center: top view or a front view. Right: the selected piece.

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Brand } from "@/components/Brand";
import { ElevationView, type DrawTarget } from "@/components/drawing/ElevationView";
import { PlanView } from "@/components/drawing/PlanView";
import { View3D, DEFAULT_CAMERA, type Camera3D } from "@/components/drawing/View3D";
import { PrintSheet } from "@/components/print/PrintSheet";
import type { Paper } from "@/lib/sheets";
import { fillLine, fillWall } from "@/lib/fill";
import { KitchenWizard } from "./KitchenWizard";
import { BathWizard } from "./BathWizard";
import { FixtureInspector } from "./FixtureInspector";
import { VANITY_LINE, VANITY_SIZES, vanitySize } from "@/lib/ready-vanities";
import { FIXTURE_LINE, FIXTURE_PICKS, PICK_NAME, withFixtureParts, withFixtures } from "@/lib/fixtures";
import { isBath, roomTypeOf, showerSides } from "@/lib/bath";
import { ROOM_NAME } from "@/lib/sheets";
import { MepPanel, mepShown, type MepShow } from "./MepPanel";
import { DEMO_ITEMS } from "@/lib/demo";
import { newSoffit } from "@/lib/soffit";
import { doorReach } from "@/lib/plan";
import { FinishPanel } from "./FinishPanel";
import { mepOf, mepPoint, moveMep, type MepItem } from "@/lib/mep";
import {
  allFrames,
  angleGap,
  findProblems,
  firstFreeOffset,
  nearestFreeOffset,
  isWall,
  itemLabel,
  itemQuad,
  pointOn,
  roomCenter,
  roomShape,
  runFrame,
  runLabel,
  wallLabel,
  wallLength,
  wrapAngle,
  type Vec,
} from "@/lib/geometry";
import { cabinetTop, copySelection, dragInPlan, dropEmptyRuns, floorSpotFor, itemRun, levelWallCabinets, moveGroup, moveRun, pasteClipboard, putOnFloor, setCrown, slideAlongRun, standsAlone, turnPivot, turnRun, type Clipboard } from "@/lib/place";
import { emptyDesign } from "@/lib/types";
import type { RoomType, Catalog, Category, DesignData, DesignRecord, ExtraItem, Island, Opening, OpeningType, PlacedItem, Product, ProductLine, Room, Soffit } from "@/lib/types";
import { useHistory } from "@/lib/useHistory";
import { fmtIn, snap } from "@/lib/units";
import { DrawRoom } from "./DrawRoom";
import { LengthInput } from "./LengthInput";
import { DrawingUpload } from "./DrawingUpload";
import { RoomPanel } from "./RoomPanel";

type Meta = Pick<DesignRecord, "name" | "customer_name" | "customer_phone" | "customer_address" | "designer_name" | "notes">;
type SaveState = "saved" | "unsaved" | "saving" | "error" | "local";
type Tab = "room" | "cabinets" | "finishes" | "mep" | "print";

/** The five steps, in the order a room gets designed. Any of them can be opened at any time. */
const STEPS: [Tab, string][] = [["room", "Room"], ["cabinets", "Cabinets & fixtures"], ["finishes", "Colors & tile"], ["mep", "Electrical & plumbing"], ["print", "Print"]];

const CATEGORY_LABEL: Record<Category, string> = {
  base: "Base cabinets",
  wall: "Wall cabinets",
  tall: "Tall cabinets",
  vanity: "Vanities",
  filler: "Fillers",
  panel: "Panels",
  appliance: "Appliances",
  accessory: "Order items (not drawn)",
  fixture: "Toilets, tubs, showers and mirrors",
};
const CATEGORY_ORDER: Category[] = ["base", "wall", "tall", "vanity", "filler", "panel", "appliance", "fixture", "accessory"];
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 8;
const collection = (p: Product) => p.name.split(/ \d/)[0];
const BATH_ORDER: Category[] = ["fixture", "vanity", "filler", "panel", "tall", "wall", "base", "accessory", "appliance"];
// the finished vanities get their own heading, first among the cabinets of a bathroom
const KITCHEN_GROUPS: (Category | "ready")[] = [...CATEGORY_ORDER, "ready"];
const BATH_GROUPS: (Category | "ready")[] = ["fixture", "ready", ...BATH_ORDER.slice(1)];

/** "Top King American Style", or just the line name for the generic appliance line. */
export function lineTitle(catalog: Catalog, line: ProductLine | undefined): string {
  if (!line) return "";
  const maker = catalog.manufacturers.find((m) => m.id === line.manufacturer_id);
  return maker && maker.name !== "Generic" ? `${maker.name} ${line.name}` : line.name;
}

function dims(p: Pick<Product, "width" | "height" | "depth">): string {
  if (p.width === null) return "";
  return [p.width, p.height, p.depth].map((v) => (v === null ? "?" : fmtIn(v, false))).join(" x ");
}

/** Crown, light rail and other molding that sits on top of the wall cabinets. */
function isCrown(p: Pick<Product, "sku" | "name" | "description">): boolean {
  return /crown|cornice/i.test(`${p.sku} ${p.name} ${p.description ?? ""}`);
}

/**
 * How tall the molding stands on the cabinet. Molding is listed by its profile size
 * in the SKU (CM4 is a 4" crown) and its catalog sizes are the stick, so the SKU wins,
 * then a width or height that reads like a profile, then a standard 3 1/2".
 */
function crownHeight(p: Pick<Product, "sku" | "width" | "height">): number {
  const fromSku = Number(p.sku.match(/(\d+(?:\.\d+)?)/)?.[1]);
  for (const v of [fromSku, p.width, p.height]) if (v !== null && Number.isFinite(v) && v >= 1 && v <= 9) return v;
  return 3.5;
}

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));

export interface EditorProps {
  initial: DesignRecord;
  catalog: Catalog;
  persist?: (meta: Meta, data: DesignData) => Promise<void>;
  uploadPhoto?: (file: File) => Promise<string>;
  backHref: string;
}

export function Editor({ initial, catalog, persist, uploadPhoto, backHref }: EditorProps) {
  const history = useHistory<DesignData>(initial.data);
  const design = history.present;
  const { apply, begin, preview, commit, undo, redo } = history;
  const [meta, setMeta] = useState<Meta>({
    name: initial.name,
    customer_name: initial.customer_name,
    customer_phone: initial.customer_phone,
    customer_address: initial.customer_address,
    designer_name: initial.designer_name,
    notes: initial.notes,
  });
  const [tab, setTab] = useState<Tab>(initial.data.items.length ? "cabinets" : "room");
  const [view, setView] = useState<string>("plan");
  // The selection: one piece the inspector shows, and any others picked with it
  // (Shift or Ctrl/Cmd click, or a box dragged in the top view).
  const [selectedId, setPrimary] = useState<string | null>(null);
  const [others, setOthers] = useState<string[]>([]);
  const setSelectedId = useCallback((id: string | null) => {
    setPrimary(id);
    setOthers([]);
  }, []);
  const selectAll = useCallback((ids: string[]) => {
    setPrimary(ids[0] ?? null);
    setOthers(ids.slice(1));
  }, []);
  const selectedIds = useMemo(() => new Set([...(selectedId ? [selectedId] : []), ...others]), [selectedId, others]);
  const multi = selectedIds.size > 1;
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const clipboard = useRef<Clipboard | null>(null);
  const pastes = useRef(0);
  const [activeRun, setActiveRun] = useState<string>("A");
  const [notice, setNotice] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // The drawing set prints on 11x17 (the K&B standard sheet); Letter is for quick handouts.
  const [paper, setPaper] = useState<Paper>("tabloid");
  const [drawing, setDrawing] = useState(false);

  const activeCatalog = useMemo<Catalog>(
    () => withFixtures({
      manufacturers: catalog.manufacturers.filter((m) => m.active),
      lines: catalog.lines.filter((l) => l.active),
      products: catalog.products.filter((p) => p.active),
      finishes: catalog.finishes.filter((f) => f.active),
      countertops: catalog.countertops.filter((c) => c.active),
    }),
    [catalog],
  );

  // cabinet lines are the lines with something other than appliances in them
  const cabinetLines = useMemo(
    () => activeCatalog.lines.filter((l) => activeCatalog.products.some((p) => p.line_id === l.id && p.category !== "appliance" && p.category !== "fixture")),
    [activeCatalog],
  );
  const designLineId = design.lineId && cabinetLines.some((l) => l.id === design.lineId) ? design.lineId : (cabinetLines[0]?.id ?? null);
  const [pickerLine, setPickerLine] = useState<string | null>(null);
  const pickerLineId = pickerLine && activeCatalog.lines.some((l) => l.id === pickerLine) ? pickerLine : designLineId;
  const [search, setSearch] = useState("");

  const problems = useMemo(() => findProblems(design), [design]);
  const problemIds = useMemo(() => new Set(problems.flatMap((p) => p.ids)), [problems]);

  const selectedItem = design.items.find((i) => i.id === selectedId) ?? null;
  const selectedOpening = design.openings.find((o) => o.id === selectedId) ?? null;
  const selectedIsland = design.islands.find((i) => i.id === selectedId) ?? null;

  // keep the active run valid if an island is removed
  const firstWall = design.room.walls[0].id;
  const activeRunValid = isWall(design.room, activeRun) || design.islands.some((i) => i.id === activeRun) ? activeRun : firstWall;
  const viewValid = view === "plan" || view === "3d" || isWall(design.room, view) || design.islands.some((i) => i.id === view) ? view : "plan";

  // ---------- saving ----------
  const [saved, setSaved] = useState<{ design: DesignData; meta: Meta }>({ design: initial.data, meta });
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const dirty = saved.design !== design || saved.meta !== meta;
  useEffect(() => {
    if (!persist || !dirty) return;
    const handle = window.setTimeout(async () => {
      setSaving(true);
      try {
        await persist(meta, design);
        setSaved({ design, meta });
        setSaveFailed(false);
      } catch {
        setSaveFailed(true);
      } finally {
        setSaving(false);
      }
    }, 1200);
    return () => window.clearTimeout(handle);
  }, [design, meta, persist, dirty, retry]);
  const save: SaveState = !persist ? "local" : saveFailed ? "error" : saving ? "saving" : dirty ? "unsaved" : "saved";

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (save === "unsaved" || save === "saving") e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [save]);

  // What "Fill this wall" placed, in plain words, kept until the designer closes it.
  const [fillNotes, setFillNotes] = useState<string[] | null>(null);
  const [wizard, setWizard] = useState(false);
  const [sketch, setSketch] = useState<File | null>(null);
  // the top view is a page drawn at 1/4" scale; zooming magnifies the page
  const [zoom, setZoom] = useState(1);
  const stage = useRef<HTMLDivElement | null>(null);
  const zoomAt = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);
  /** Zoom around a point on the screen, or the middle of the view. */
  const zoomTo = useCallback((next: (z: number) => number, x?: number, y?: number) => {
    const s = stage.current?.getBoundingClientRect();
    const r = stage.current?.querySelector("svg")?.getBoundingClientRect();
    if (!s || !r) return;
    const cx = x ?? s.left + s.width / 2;
    const cy = y ?? s.top + s.height / 2;
    zoomAt.current = { fx: (cx - r.left) / r.width, fy: (cy - r.top) / r.height, x: cx, y: cy };
    setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next(z))));
  }, []);
  const zoomFit = () => {
    const s = stage.current;
    const r = s?.querySelector("svg")?.getBoundingClientRect();
    if (s && r) zoomTo((z) => Math.min((s.offsetWidth - 2) / (r.width / zoom), (s.offsetHeight - 2) / (r.height / zoom)) || z);
  };
  // keep the point that was zoomed on where it was
  useLayoutEffect(() => {
    const a = zoomAt.current;
    const s = stage.current;
    const r = s?.querySelector("svg")?.getBoundingClientRect();
    zoomAt.current = null;
    if (!a || !s || !r) return;
    s.scrollLeft += r.left + a.fx * r.width - a.x;
    s.scrollTop += r.top + a.fy * r.height - a.y;
  }, [zoom]);
  // a trackpad pinch, or Ctrl/Cmd and the wheel
  const stageRef = useCallback((el: HTMLDivElement | null) => {
    stage.current = el;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const d = Math.max(-25, Math.min(25, e.deltaY));
      zoomTo((z) => z * Math.exp(-d * 0.01), e.clientX, e.clientY);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { el.removeEventListener("wheel", wheel); stage.current = null; };
  }, [zoomTo]);
  const [help, setHelp] = useState(false);
  const bath = isBath(design);
  const kind = ROOM_NAME[roomTypeOf(design)].toLowerCase();
  // A design with nothing in it asks what is being designed before anything else.
  const [asked, setAsked] = useState(false);
  const starting = !asked && !design.roomType && !design.items.length && !design.openings.length && !design.islands.length;
  const startAs = (type: RoomType, withWizard: boolean) => {
    apply((d) => ({ ...d, roomType: type, room: emptyDesign(type).room }));
    setAsked(true);
    setWizard(withWizard);
    setTab("room");
  };
  const openStep = (t: Tab) => {
    setTab(t);
    if (t === "mep") {
      setView("plan");
      setSelectedId(null);
    }
  };

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((n) => (n === msg ? null : n)), 3500);
  }, []);

  // ---------- edits ----------
  const updateItem = useCallback(
    (id: string, patch: Partial<PlacedItem>) => apply((d) => dropEmptyRuns({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) })),
    [apply],
  );
  const updateOpening = useCallback(
    (id: string, patch: Partial<Opening>) => apply((d) => ({ ...d, openings: d.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)) })),
    [apply],
  );
  const updateIsland = useCallback(
    (id: string, patch: Partial<Island>) => apply((d) => ({ ...d, islands: d.islands.map((o) => (o.id === id ? { ...o, ...patch } : o)) })),
    [apply],
  );

  const removeIds = useCallback(
    (ids: Set<string>) => {
      if (!ids.size) return;
      apply((d) =>
        dropEmptyRuns({
          ...d,
          items: d.items.filter((i) => !ids.has(i.id) && !ids.has(i.run)),
          openings: d.openings.filter((o) => !ids.has(o.id)),
          islands: d.islands.filter((i) => !ids.has(i.id)),
        }),
      );
      setSelectedId(null);
    },
    [apply, setSelectedId],
  );
  const removeSelected = useCallback(() => removeIds(selectedIds), [removeIds, selectedIds]);
  /** The inspector's Remove takes away only the piece it shows. */
  const removeShown = useCallback(() => {
    if (selectedId) removeIds(new Set([selectedId]));
  }, [removeIds, selectedId]);

  /** Lifts a piece off its wall onto a floor run of its own, out in front of where it stood. */
  const liftOntoFloor = useCallback(
    (item: PlacedItem) => {
      if (item.mountHeight > 0) {
        flash("Wall cabinets and hoods hang on a wall, so they stay on one.");
        return;
      }
      const runId = uid();
      apply((d) => {
        const it = d.items.find((i) => i.id === item.id);
        return it ? putOnFloor(d, it.id, floorSpotFor(d, it), runId) : d;
      });
      setActiveRun(runId);
    },
    [apply, flash],
  );

  /** Fill the chosen wall with standard cabinets and fillers (owner, 2026-11-21: easy for anyone). */
  const fillActiveWall = () => {
    const run = activeRunValid;
    if (!isWall(design.room, run)) {
      flash("Pick a wall to fill. Islands are filled by adding cabinets to them.");
      return;
    }
    const r = fillWall(design, activeCatalog, run, uid);
    setFillNotes(r.notes);
    if (!r.items.length) return;
    const line = fillLine(activeCatalog, design);
    apply((d) => ({ ...d, items: [...d.items, ...r.items], lineId: d.lineId ?? line }));
    selectAll(r.items.map((i) => i.id));
  };

  /** Add a product to the chosen run, or, when it was dragged in, where it was dropped. */
  const addProduct = (p: Product, at?: { run: string; center: number }) => {
    if (!p.placeable || p.width === null || p.height === null || p.depth === null) {
      addExtra(p);
      return;
    }
    const run = at?.run ?? activeRunValid;
    if (at) setActiveRun(at.run);
    const mount = p.mount_height ?? 0;
    if (!isWall(design.room, run) && (p.category === "wall" || p.style === "hood" || mount > 0)) {
      flash("Wall-hung pieces go on a wall. Pick a wall first.");
      return;
    }
    if (roomShape(design.room).walls.some((w) => w.id === run && w.open) && (p.category === "wall" || p.style === "hood" || mount > 0)) {
      flash(`${wallLabel(design.room, run)} is open, so there is nothing to hang this on. Pick another wall.`);
      return;
    }
    const width = p.width;
    const height = p.height;
    const dropAt = at ? nearestFreeOffset(design, run, width, [mount, mount + height], at.center - width / 2) : null;
    if (at && dropAt === null && p.style !== "hood") {
      flash(`There is no room for ${p.sku} on ${runLabel(design, run)}. Make room first, or drop it on another wall.`);
      return;
    }
    let offset = dropAt ?? firstFreeOffset(design, run, width, [mount, mount + height]);
    if (p.style === "hood") {
      // center a new hood over the first range on this run that has no hood yet
      const hoods = design.items.filter((i) => i.run === run && i.style === "hood");
      const range = design.items
        .filter((i) => i.run === run && i.style === "range")
        .sort((a, b) => a.offset - b.offset)
        .find((r) => !hoods.some((h) => h.offset < r.offset + r.width && r.offset < h.offset + h.width));
      if (range) offset = range.offset + (range.width - width) / 2;
    }
    // Wall cabinets, bridges included, run to the top: flush with the ceiling, or just
    // under the crown molding when the design has some. Anything else hangs where the
    // catalog says, but never through the ceiling.
    let mountHeight = mount;
    if (mountHeight > 0) {
      mountHeight = p.category === "wall" ? Math.max(0, cabinetTop(design) - height) : Math.min(mountHeight, Math.max(0, design.room.ceiling - height));
    }
    const line = activeCatalog.lines.find((l) => l.id === p.line_id);
    let item: PlacedItem = {
      id: uid(),
      productId: p.id,
      code: p.sku,
      name: p.name,
      lineName: lineTitle(activeCatalog, line),
      category: p.category,
      style: p.style,
      run,
      offset,
      width,
      height,
      depth: p.depth,
      mountHeight,
      doors: p.doors,
      drawers: p.drawers,
      splitHeight: p.split_height,
      doorOpen: p.door_open,
      finishId: null,
      hinge: "left",
    };
    item = withFixtureParts(item);
    if (item.shower) {
      // the valve and head go on an end that is a wall of the room
      const sides = showerSides(design, item);
      const side = sides.left === "room" ? "left" : sides.right === "room" ? "right" : "back";
      item = { ...item, shower: { ...item.shower, plumbing: side, niche: side === "back" ? null : item.shower.niche } };
    }
    apply((d) => ({
      ...d,
      items: [...d.items, item],
      // the first cabinet sets the design's line if none was chosen yet
      lineId: d.lineId ?? (p.category !== "appliance" && p.category !== "fixture" ? p.line_id : d.lineId),
    }));
    setSelectedId(item.id);
    if (isWall(design.room, run) && offset + width > wallLength(design.room, run)) flash(`No room left on ${wallLabel(design.room, run)}. The piece is placed past the end; move or resize it.`);
  };

  /** Change the design's cabinet line and move every placed cabinet to the same SKU in that line where it exists. */
  const switchLine = (lineId: string) => {
    const line = activeCatalog.lines.find((l) => l.id === lineId);
    const first = activeCatalog.finishes.find((f) => f.line_id === lineId);
    const missing: string[] = [];
    let moved = 0;
    const items = design.items.map((it) => {
      const prod = activeCatalog.products.find((p) => p.id === it.productId);
      if (!prod || prod.category === "appliance" || prod.category === "fixture" || prod.line_id === lineId) return it;
      const match = activeCatalog.products.find((p) => p.line_id === lineId && p.placeable && p.sku.toUpperCase() === prod.sku.toUpperCase());
      if (!match || match.width === null || match.height === null || match.depth === null) {
        missing.push(prod.sku);
        return it;
      }
      moved++;
      return {
        ...it,
        productId: match.id,
        code: match.sku,
        name: match.name,
        lineName: lineTitle(activeCatalog, line),
        category: match.category,
        style: match.style,
        width: match.width,
        height: match.height,
        depth: match.depth,
        doors: match.doors,
        drawers: match.drawers,
        splitHeight: match.split_height,
        finishId: null,
      };
    });
    apply((d) => ({ ...d, lineId, finishId: first?.id ?? d.finishId, items }));
    setPickerLine(lineId);
    if (moved || missing.length) {
      const uniq = [...new Set(missing)];
      flash(
        `${moved} piece${moved === 1 ? "" : "s"} moved to ${line?.name ?? "the new line"}.` +
          (uniq.length ? ` No match for ${uniq.slice(0, 6).join(", ")}${uniq.length > 6 ? "..." : ""}; those stay as they were. Pick replacements from Other sizes.` : ""),
      );
    }
  };

  const addExtra = (p: Product) => {
    const line = activeCatalog.lines.find((l) => l.id === p.line_id);
    // Crown molding sits on top of the wall cabinets, so the first piece of it
    // drops them far enough to leave room for it.
    const crown = isCrown(p) && !design.crown ? crownHeight(p) : 0;
    apply((d) => {
      const withCrown = crown ? setCrown(d, crown) : d;
      const existing = withCrown.extras.find((x) => x.productId === p.id && x.finishId === null);
      if (existing) return { ...withCrown, extras: withCrown.extras.map((x) => (x === existing ? { ...x, qty: x.qty + 1 } : x)) };
      const extra: ExtraItem = { id: uid(), productId: p.id, code: p.sku, name: p.name, lineName: lineTitle(activeCatalog, line), qty: 1, finishId: null };
      return { ...withCrown, extras: [...withCrown.extras, extra] };
    });
    flash(
      crown
        ? `${p.sku} added to the order list. The wall cabinets dropped to ${fmtIn(design.room.ceiling - crown)} so the ${fmtIn(crown)} crown fits above them.`
        : `${p.sku} added to the order list. It prints with the cabinet list but is not drawn.`,
    );
  };

  /** Swap a placed piece for another catalog product, keeping its place in the run. */
  const swapProduct = (item: PlacedItem, p: Product) => {
    if (p.width === null || p.height === null || p.depth === null) return;
    const parts = p.category === "fixture" ? withFixtureParts({ ...item, name: p.name, style: p.style }) : null;
    updateItem(item.id, {
      ...(parts ? { shower: parts.shower, tubFaucet: parts.tubFaucet } : {}),
      productId: p.id,
      code: p.sku,
      name: p.name,
      category: p.category,
      style: p.style,
      width: p.width,
      height: p.height,
      depth: p.depth,
      doors: p.doors,
      drawers: p.drawers,
      splitHeight: p.split_height,
      doorOpen: p.door_open,
      mountHeight: p.mount_height ?? (item.mountHeight > 0 && p.category === "wall" ? item.mountHeight : 0),
    });
  };

  const addOpening = (type: OpeningType) => {
    const solid = roomShape(design.room).walls.filter((w) => !w.open);
    const wall = solid.some((w) => w.id === activeRunValid) ? activeRunValid : solid[0]?.id;
    if (!wall) {
      flash("Every wall is open. Turn one back into a wall under Room first.");
      return;
    }
    const width = type === "door" ? 32 : 36;
    const op: Opening = {
      id: uid(),
      wall,
      type,
      width,
      offset: Math.max(0, Math.min(wallLength(design.room, wall) - width, wallLength(design.room, wall) / 2 - width / 2)),
      height: type === "window" ? 42 : 80,
      sill: type === "window" ? 42 : 0,
      hinge: "left",
    };
    apply((d) => ({ ...d, openings: [...d.openings, op] }));
    setSelectedId(op.id);
  };

  const addIsland = () => {
    const n = design.islands.length + 1;
    const isl: Island = {
      id: uid(),
      name: `Island ${n}`,
      x: Math.round(roomCenter(design.room).x - 36),
      y: Math.round(roomCenter(design.room).y - 12),
      rotation: 0,
    };
    apply((d) => ({ ...d, islands: [...d.islands, isl] }));
    setActiveRun(isl.id);
    setSelectedId(isl.id);
    setTab("cabinets");
  };

  // ---------- dragging ----------
  const drag = useRef<{
    target: DrawTarget;
    svg: SVGSVGElement;
    viewKind: "plan" | "elev";
    start: { x: number; y: number };
    startOffset: number;
    startXY: { x: number; y: number };
    startAngle: number; // turning a run: the run's angle when the drag started
    pivot: Vec | null; // turning a run: the point it swings around
    grabAngle: number; // turning a run: where the pointer was, around the pivot
    newRunId: string; // used if the piece comes off its wall onto the floor
    landedOn: string | null; // the run the piece ended up on, so new pieces follow it there
    moved: boolean;
    cycleTo: string | null;
    group: Set<string> | null; // several pieces dragged together
    collapseTo: string | null; // a click without dragging on one of several selects just that one
  } | null>(null);
  // a box dragged over the top view's empty floor selects what it touches
  const boxDrag = useRef<{ svg: SVGSVGElement; start: { x: number; y: number }; additive: boolean; moved: boolean } | null>(null);

  const svgPoint = (svg: SVGSVGElement, clientX: number, clientY: number) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  // ---------- the Electrical tab: picking and dragging symbols in the top view ----------
  const [mepShow, setMepShow] = useState<MepShow>("power");
  const [mepSel, setMepSel] = useState<string | null>(null);
  const mepDrag = useRef<{ id: string; svg: SVGSVGElement; start: { x: number; y: number }; from: MepItem; moved: boolean } | null>(null);
  const startMepDrag = (e: ReactPointerEvent<SVGElement>, id: string) => {
    const svg = (e.currentTarget as SVGElement).ownerSVGElement;
    const m = mepOf(design).items.find((x) => x.id === id);
    setMepSel(id);
    if (!svg || !m || e.button !== 0) return;
    mepDrag.current = { id, svg, start: svgPoint(svg, e.clientX, e.clientY), from: m, moved: false };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const dr = mepDrag.current;
      if (!dr) return;
      const p = svgPoint(dr.svg, e.clientX, e.clientY);
      if (!dr.moved) {
        if (Math.hypot(p.x - dr.start.x, p.y - dr.start.y) < 1.5) return;
        dr.moved = true;
        begin();
      }
      preview((d) => {
        const mep = mepOf(d);
        const at = dr.from.wall ? mepPoint(d, dr.from).p : { x: dr.from.x, y: dr.from.y };
        const moved = moveMep(d, dr.from, { x: at.x + p.x - dr.start.x, y: at.y + p.y - dr.start.y });
        return { ...d, mep: { ...mep, items: mep.items.map((x) => (x.id === dr.id ? { ...moved, auto: false } : x)) } };
      });
    };
    const up = () => {
      if (mepDrag.current?.moved) commit();
      mepDrag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  });

  const handleTargetDown = (viewKind: "plan" | "elev", e: ReactPointerEvent<SVGElement>, target: DrawTarget) => {
    if (target.kind === "turn") {
      // the grip turns the run; whatever is selected stays selected
      const svg = (e.currentTarget as SVGElement).ownerSVGElement;
      const pivot = turnPivot(design, target.id);
      const run = design.islands.find((i) => i.id === target.id);
      if (!svg || !pivot || !run || e.button !== 0) return;
      const start = svgPoint(svg, e.clientX, e.clientY);
      drag.current = {
        target,
        svg,
        viewKind,
        start,
        startOffset: 0,
        startXY: { x: run.x, y: run.y },
        startAngle: run.rotation,
        pivot,
        grabAngle: (Math.atan2(start.y - pivot.y, start.x - pivot.x) * 180) / Math.PI,
        newRunId: uid(),
        landedOn: null,
        moved: false,
        cycleTo: null,
        group: null,
        collapseTo: null,
      };
      return;
    }
    if (target.kind === "wall") {
      setActiveRun(target.id);
      setSelectedId(null);
      return;
    }
    const svgEl = (e.currentTarget as SVGElement).ownerSVGElement;
    let cycleTo: string | null = null;
    if (viewKind === "plan" && target.kind === "item" && svgEl) {
      // In the top view wall cabinets sit over base cabinets. Clicking the same spot
      // again steps down through every piece stacked there.
      const p = svgPoint(svgEl, e.clientX, e.clientY);
      const stack = [...design.items]
        .sort((a, b) => b.mountHeight - a.mountHeight)
        .filter((it) => {
          const f = runFrame(design, it.run);
          if (!f) return false;
          return insideQuad(p, itemQuad(it, f));
        });
      if (stack.length > 1) {
        const idx = stack.findIndex((it) => it.id === selectedId);
        // keep the current piece so it can be dragged; a click without dragging steps to the next one
        target = { kind: "item", id: stack[idx === -1 ? 0 : idx].id };
        if (idx !== -1) cycleTo = stack[(idx + 1) % stack.length].id;
      }
    }
    // Shift or Ctrl/Cmd click adds a piece to the selection, or takes it out again
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    let group: Set<string> | null = null;
    let collapseTo: string | null = null;
    if (additive) {
      if (selectedIds.has(target.id)) {
        selectAll([...selectedIds].filter((id) => id !== target.id));
        return;
      }
      group = new Set([target.id, ...selectedIds]);
      selectAll([...group]);
    } else if (multi && selectedIds.has(target.id)) {
      // dragging one of several moves them all
      group = selectedIds;
      collapseTo = target.id;
      selectAll([target.id, ...[...selectedIds].filter((id) => id !== target.id)]);
    } else setSelectedId(target.id);
    if (target.kind === "item") {
      const it = design.items.find((i) => i.id === target.id);
      if (it) setActiveRun(it.run);
    }
    if (target.kind === "island") setActiveRun(target.id);
    if (target.kind === "opening") {
      const op = design.openings.find((o) => o.id === target.id);
      if (op) setActiveRun(op.wall);
    }
    const svg = svgEl;
    if (!svg || e.button !== 0) return;
    const start = svgPoint(svg, e.clientX, e.clientY);
    const it = design.items.find((i) => i.id === target.id);
    const op = design.openings.find((o) => o.id === target.id);
    const isl = design.islands.find((i) => i.id === target.id);
    drag.current = {
      target,
      svg,
      viewKind,
      start,
      startOffset: it?.offset ?? op?.offset ?? 0,
      startXY: isl ? { x: isl.x, y: isl.y } : { x: 0, y: 0 },
      startAngle: 0,
      pivot: null,
      grabAngle: 0,
      newRunId: uid(),
      landedOn: null,
      moved: false,
      cycleTo: group ? null : cycleTo,
      group: group && group.size > 1 ? group : null,
      collapseTo,
    };
  };

  const boxIds = (d: DesignData, r: { x0: number; y0: number; x1: number; y1: number }) => {
    const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
    const inBox = (p: Vec) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
    const corners: Vec[] = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
    const ids: string[] = [];
    for (const it of d.items) {
      const f = runFrame(d, it.run);
      if (!f) continue;
      const q = itemQuad(it, f);
      if (q.some(inBox) || corners.some((c) => insideQuad(c, q))) ids.push(it.id);
    }
    for (const op of d.openings) {
      const f = runFrame(d, op.wall);
      if (f && inBox(pointOn(f, op.offset + op.width / 2, 0))) ids.push(op.id);
    }
    return ids;
  };

  const handleBackgroundDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const svg = e.currentTarget;
    boxDrag.current = { svg, start: svgPoint(svg, e.clientX, e.clientY), additive: e.shiftKey || e.metaKey || e.ctrlKey, moved: false };
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const bx = boxDrag.current;
      if (bx) {
        const p = svgPoint(bx.svg, e.clientX, e.clientY);
        if (!bx.moved && Math.hypot(p.x - bx.start.x, p.y - bx.start.y) < 1.5) return;
        bx.moved = true;
        setBox({ x0: bx.start.x, y0: bx.start.y, x1: p.x, y1: p.y });
        return;
      }
      const dr = drag.current;
      if (!dr) return;
      const p = svgPoint(dr.svg, e.clientX, e.clientY);
      const dx = p.x - dr.start.x;
      const dy = p.y - dr.start.y;
      if (!dr.moved) {
        if (Math.hypot(dx, dy) < 1.5) return;
        dr.moved = true;
        begin();
      }
      const { target } = dr;
      if (dr.group) {
        const group = dr.group;
        preview((d) => (dr.viewKind === "plan" ? moveGroup(d, group, dx, dy) : moveGroup(d, group, 0, 0, dx)));
        return;
      }
      if (target.kind === "island") {
        preview((d) => moveRun(d, target.id, dr.startXY.x + dx, dr.startXY.y + dy));
        return;
      }
      if (target.kind === "turn") {
        const pivot = dr.pivot;
        if (!pivot) return;
        const now = (Math.atan2(p.y - pivot.y, p.x - pivot.x) * 180) / Math.PI;
        const raw = dr.startAngle + now - dr.grabAngle;
        // free turning with Shift or Alt held, otherwise every 15 degrees
        const angle = e.shiftKey || e.altKey ? wrapAngle(raw) : wrapAngle(snap(raw, 15));
        preview((d) => turnRun(d, target.id, angle));
        return;
      }
      preview((d) => {
        if (target.kind === "item") {
          const next = dr.viewKind === "plan" ? dragInPlan(d, target.id, dx, dy, dr.newRunId) : slideAlongRun(d, target.id, dx);
          // note where it landed: a piece dragged onto the floor takes the "add here" target with it
          dr.landedOn = next.items.find((i) => i.id === target.id)?.run ?? null;
          return next;
        }
        if (target.kind === "opening") {
          const op = d.openings.find((o) => o.id === target.id);
          if (!op) return d;
          const frame = runFrame(d, op.wall);
          if (!frame) return d;
          const delta = dr.viewKind === "plan" ? dx * frame.u.x + dy * frame.u.y : dx;
          const next = Math.max(0, Math.min(frame.length - op.width, snap(dr.startOffset + delta, 0.5)));
          return { ...d, openings: d.openings.map((o) => (o.id === op.id ? { ...o, offset: next } : o)) };
        }
        return d;
      });
    };
    const up = (e: PointerEvent) => {
      const bx = boxDrag.current;
      if (bx) {
        boxDrag.current = null;
        if (!bx.moved) {
          if (!bx.additive) setSelectedId(null);
          return;
        }
        const p = svgPoint(bx.svg, e.clientX, e.clientY);
        const hits = boxIds(design, { x0: bx.start.x, y0: bx.start.y, x1: p.x, y1: p.y });
        selectAll(bx.additive ? [...new Set([...selectedIds, ...hits])] : hits);
        setBox(null);
        return;
      }
      const dr = drag.current;
      if (dr?.moved) {
        commit();
        if (dr.landedOn) setActiveRun(dr.landedOn);
      } else if (dr?.cycleTo) setSelectedId(dr.cycleTo);
      else if (dr?.collapseTo) setSelectedId(dr.collapseTo);
      drag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [begin, preview, commit, design, selectedIds, selectAll, setSelectedId]);

  // ---------- drawing the room ----------
  // pieces stay on the wall with the same letter, so a redrawn room needs at least that many walls
  const minWalls = Math.max(
    3,
    ...design.room.walls.map((w, i) => (design.items.some((it) => it.run === w.id) || design.openings.some((o) => o.wall === w.id) ? i + 1 : 0)),
  );
  const startDrawing = () => {
    setSelectedId(null);
    setView("plan");
    setDrawing(true);
  };
  const finishDrawing = (room: Room) => {
    apply((d) => ({ ...d, room }));
    setDrawing(false);
    setActiveRun(room.walls[0].id);
  };

  // ---------- keyboard ----------
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (drawing) return; // the drawing tool has its own keys
      const el = e.target as HTMLElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      // copy, cut, paste and duplicate; the copy keeps each piece's catalog snapshot
      if (mod && ["c", "x", "v", "d", "a"].includes(e.key.toLowerCase())) {
        const k = e.key.toLowerCase();
        if (k === "a") {
          e.preventDefault();
          selectAll([...design.items.map((i) => i.id), ...design.openings.map((o) => o.id)]);
          return;
        }
        if (k === "v") {
          if (!clipboard.current) return;
          e.preventDefault();
          pastes.current += 1;
          const out = pasteClipboard(design, clipboard.current, 24 * pastes.current, uid);
          apply(() => out.design);
          selectAll(out.ids);
          return;
        }
        const clip = copySelection(design, selectedIds);
        if (!clip) return;
        e.preventDefault();
        if (k === "d") {
          const out = pasteClipboard(design, clip, 24, uid);
          apply(() => out.design);
          selectAll(out.ids);
          return;
        }
        clipboard.current = clip;
        pastes.current = 0;
        const n = clip.items.length;
        if (k === "x") removeSelected();
        flash(`${k === "x" ? "Cut" : "Copied"} ${n} piece${n === 1 ? "" : "s"}. Press Ctrl/Cmd+V to paste.`);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        removeSelected();
        return;
      }
      if (e.key === "Escape") {
        if (previewing) setPreviewing(false);
        else setSelectedId(null);
        return;
      }
      // R turns a free standing piece or island; the arrows move or slide the selection
      if (e.key.toLowerCase() === "r" && !mod && !multi) {
        const run = selectedIsland ?? (selectedItem ? itemRun(design, selectedItem) : null);
        if (!run) return;
        e.preventDefault();
        const step = e.shiftKey ? -15 : 15;
        // read the angle inside the edit, so holding R keeps turning
        apply((d) => {
          const now = d.islands.find((i) => i.id === run.id);
          return now ? turnRun(d, now.id, now.rotation + step) : d;
        });
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (!selectedId) return;
        e.preventDefault();
        const step = e.shiftKey ? 3 : 0.5;
        const sign = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
        const horiz = e.key === "ArrowLeft" || e.key === "ArrowRight";
        if (multi) {
          apply((d) => moveGroup(d, selectedIds, horiz ? sign * step : 0, horiz ? 0 : sign * step, sign * step));
          return;
        }
        // a piece standing on its own floor run moves across the floor, not along a run
        const own = selectedItem && standsAlone(design, selectedItem) ? itemRun(design, selectedItem) : null;
        const run = selectedIsland ?? own;
        if (run) {
          updateIsland(run.id, horiz ? { x: run.x + sign * step } : { y: run.y + sign * step });
        } else if (selectedItem) updateItem(selectedItem.id, { offset: selectedItem.offset + sign * step });
        else if (selectedOpening) updateOpening(selectedOpening.id, { offset: selectedOpening.offset + sign * step });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [apply, design, drawing, flash, multi, previewing, undo, redo, removeSelected, selectAll, selectedId, selectedIds, selectedIsland, selectedItem, selectedOpening, setSelectedId, updateIsland, updateItem, updateOpening]);

  // ---------- drag from the catalog (owner, 2026-11-21) ----------
  const dropProduct = (e: React.DragEvent<HTMLDivElement>) => {
    const id = e.dataTransfer.getData("text/x-product");
    const p = activeCatalog.products.find((x) => x.id === id);
    if (!p) return;
    e.preventDefault();
    const svg = e.currentTarget.querySelector("svg");
    if (!svg) {
      addProduct(p);
      return;
    }
    const pt = svgPoint(svg as SVGSVGElement, e.clientX, e.clientY);
    if (viewValid !== "plan") {
      // a front view: its x axis is the offset along that wall or island
      if (runFrame(design, viewValid)) addProduct(p, { run: viewValid, center: pt.x });
      return;
    }
    // the top view: the wall or island the drop is nearest to, measured into the room
    let best: { run: string; center: number; score: number } | null = null;
    for (const f of allFrames(design)) {
      const dx = pt.x - f.origin.x;
      const dy = pt.y - f.origin.y;
      const along = dx * f.u.x + dy * f.u.y;
      const into = dx * f.n.x + dy * f.n.y;
      const deep = f.kind === "island" ? 48 : 60;
      if (along < -12 || along > f.length + (f.kind === "island" ? 48 : 12) || into < -18 || into > deep) continue;
      if (f.kind === "wall" && f.open) continue;
      const score = Math.abs(into - 12);
      if (!best || score < best.score) best = { run: f.id, center: along, score };
    }
    if (!best) {
      flash("Drop it next to a wall or an island.");
      return;
    }
    addProduct(p, { run: best.run, center: best.center });
  };

  // ---------- on-screen buttons for the selection (owner, 2026-11-21: nothing needs the keyboard) ----------
  const [hasClip, setHasClip] = useState(false);
  const duplicateSelection = () => {
    const clip = copySelection(design, selectedIds);
    if (!clip) return;
    const out = pasteClipboard(design, clip, 24, uid);
    apply(() => out.design);
    selectAll(out.ids);
  };
  const copySelectionToClip = () => {
    const clip = copySelection(design, selectedIds);
    if (!clip) return;
    clipboard.current = clip;
    pastes.current = 0;
    setHasClip(true);
    flash(`Copied ${clip.items.length} piece${clip.items.length === 1 ? "" : "s"}. Press Paste to place a copy.`);
  };
  const pasteFromClip = () => {
    if (!clipboard.current) return;
    pastes.current += 1;
    const out = pasteClipboard(design, clipboard.current, 24 * pastes.current, uid);
    apply(() => out.design);
    selectAll(out.ids);
  };
  const turnSelection = (step: number) => {
    const run = selectedIsland ?? (selectedItem ? itemRun(design, selectedItem) : null);
    if (!run) {
      flash("Pieces on a wall follow the wall. Drag a piece off the wall to turn it.");
      return;
    }
    apply((d) => {
      const now = d.islands.find((i) => i.id === run.id);
      return now ? turnRun(d, now.id, now.rotation + step) : d;
    });
  };

  // ---------- preview ----------
  // The package is drawn at its real paper size, so it is scaled down to fit the window.
  const previewBody = useRef<HTMLDivElement | null>(null);
  const previewSheet = useRef<HTMLDivElement | null>(null);
  const [previewFit, setPreviewFit] = useState({ k: 1, w: 0, h: 0 });
  useEffect(() => {
    if (!previewing) return;
    const body = previewBody.current;
    const sheet = previewSheet.current;
    if (!body || !sheet) return;
    const fit = () => {
      const w = sheet.offsetWidth;
      const h = sheet.offsetHeight;
      if (!w || !h) return;
      const k = Math.min(1, Math.max(0.25, (body.clientWidth - 32) / w));
      setPreviewFit({ k, w, h });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(body);
    ro.observe(sheet);
    return () => ro.disconnect();
  }, [previewing]);

  // ---------- printing ----------
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    const t = window.setTimeout(() => window.print(), 150);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);

  const record: DesignRecord = { ...initial, ...meta, data: design, updated_at: new Date().toISOString() };

  const runs = [
    ...roomShape(design.room).walls.map((w) => ({ id: w.id, label: w.label, wall: true, open: !!w.open })),
    ...design.islands.map((i) => ({ id: i.id, label: i.name, wall: false, open: false })),
  ];

  // ---------- render ----------
  return (
    <div className="editor">
      <header className="topbar no-print">
        <Link href={backHref} className="topbar-back" aria-label="Back to designs">
          <Brand size={22} />
        </Link>
        <input
          className="topbar-name"
          value={meta.name}
          onChange={(e) => setMeta((m) => ({ ...m, name: e.target.value }))}
          aria-label="Design name"
        />
        <span className={`save-pill save-${save}`} onClick={() => save === "error" && setRetry((n) => n + 1)} role={save === "error" ? "button" : undefined}>
          {save === "saved" && "Saved"}
          {save === "unsaved" && "Unsaved changes"}
          {save === "saving" && "Saving..."}
          {save === "error" && "Not saved. Click to retry."}
          {save === "local" && "Sandbox. Not saved."}
        </span>
        <div className="topbar-actions">
          <button className="btn btn-ghost" onClick={undo} disabled={!history.canUndo} title="Undo (Ctrl/Cmd+Z)">
            Undo
          </button>
          <button className="btn btn-ghost" onClick={redo} disabled={!history.canRedo} title="Redo (Ctrl/Cmd+Shift+Z)">
            Redo
          </button>
          <button className="btn btn-primary" onClick={() => setPreviewing(true)} title="See every page, then print or save as PDF">
            Preview and print
          </button>
        </div>
      </header>

      <nav className="steps no-print" aria-label="Steps">
        {STEPS.map(([t, label], i) => (
          <button key={t} className={`step ${tab === t ? "step-on" : ""}`} aria-current={tab === t ? "step" : undefined} onClick={() => openStep(t)}>
            <span className="step-n">{i + 1}</span>
            {label}
          </button>
        ))}
      </nav>

      <div className="editor-body no-print">
        {/* ---------- left panel ---------- */}
        <aside className="panel panel-left">
          {(tab === "cabinets" || tab === "mep") && (
            <div className="run-picker">
              <label className="field">
                <span className="field-label">Add to</span>
                <select className="input" value={activeRunValid} onChange={(e) => { setActiveRun(e.target.value); if (viewValid !== "plan" && viewValid !== "3d") setView(e.target.value); }}>
                  {runs.filter((x) => tab === "cabinets" || (x.wall && !x.open)).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </label>
              {tab === "cabinets" && design.items.length === 0 && !design.fromDrawing && (
                <button className="btn btn-primary btn-fill" onClick={() => setWizard(true)}>Lay out the {kind} for me</button>
              )}
              {tab === "cabinets" && (design.items.length > 0 || design.fromDrawing) && !bath && isWall(design.room, activeRunValid) && (
                <button className="btn btn-secondary btn-fill" onClick={fillActiveWall} title="Fills the empty parts of this wall with standard cabinets and fillers. Nothing already placed moves.">
                  Fill {wallLabel(design.room, activeRunValid)} with cabinets
                </button>
              )}
              {tab === "cabinets" && fillNotes && (
                <div className="fill-notes" role="status">
                  {fillNotes.map((n, i) => <p key={i}>{n}</p>)}
                  <button className="btn btn-ghost btn-small" onClick={() => setFillNotes(null)}>OK</button>
                </div>
              )}
            </div>
          )}

          {tab === "cabinets" && (
            <ProductPicker
              catalog={activeCatalog}
              lines={cabinetLines}
              lineId={pickerLineId}
              onLine={setPickerLine}
              search={search}
              onSearch={setSearch}
              onAdd={addProduct}
              target={runLabel(design, activeRunValid)}
              bath={bath}
            />
          )}

          {tab === "room" && (
            <div className="panel-scroll">
              {fillNotes && (
                <div className="fill-notes" role="status">
                  {fillNotes.map((n, i) => <p key={i}>{n}</p>)}
                  <button className="btn btn-ghost btn-small" onClick={() => setFillNotes(null)}>OK</button>
                </div>
              )}
              <label className="btn btn-primary upload-btn">{design.fromDrawing ? "Read another hand drawing" : "Upload a hand drawing"}
                <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) setSketch(f); e.target.value = ""; }} />
              </label>
              {design.drawingUrl && <a className="link-btn" href={design.drawingUrl} target="_blank" rel="noreferrer">See the hand drawing</a>}
              {(design.items.length > 0 || design.openings.length > 0) && <span className="muted">A new drawing replaces this room and everything in it. Undo brings it back.</span>}
              <div className="field">
                <span className="field-label">This is a</span>
                <div className="chips">
                  {(["kitchen", "bathroom", "shower"] as const).map((t) => (
                    <button key={t} className={`chip ${roomTypeOf(design) === t ? "chip-on" : ""}`} onClick={() => apply((d) => ({ ...d, roomType: t }))}>{ROOM_NAME[t]}</button>
                  ))}
                </div>
              </div>
              <button className="btn btn-secondary" onClick={() => setWizard(true)}>
                {design.items.length || design.fromDrawing ? "Start over with the wizard" : `Lay out the ${kind} for me`}
              </button>
              <h3 className="cat-title">Doors and windows</h3>
              <div className="chips">
                <button className="btn btn-secondary btn-small" onClick={() => addOpening("door")}>+ Door</button>
                <button className="btn btn-secondary btn-small" onClick={() => addOpening("window")}>+ Window</button>
                <button className="btn btn-secondary btn-small" onClick={() => addOpening("opening")}>+ Doorway</button>
              </div>
              {design.openings.length > 0 && (
                <ul className="list">
                  {design.openings.map((o) => (
                    <li key={o.id}>
                      <button className={`list-btn ${selectedId === o.id ? "list-on" : ""}`} onClick={() => setSelectedId(o.id)}>
                        {o.type === "door" ? "Door" : o.type === "window" ? "Window" : "Doorway"} · {wallLabel(design.room, o.wall)} · {fmtIn(o.width)}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <RoomPanel design={design} apply={apply} flash={flash} selectedRun={activeRunValid} onSelectWall={(id) => setActiveRun(id)} onDraw={startDrawing} drawing={drawing} />
              <details className="more">
              <summary>Islands, soffits and demolition</summary>
              <div className="stack">
              <h3 className="cat-title">Islands</h3>
              <ul className="list">
                {design.islands.map((i) => (
                  <li key={i.id}>
                    <button className={`list-btn ${selectedId === i.id ? "list-on" : ""}`} onClick={() => setSelectedId(i.id)}>
                      {i.name}
                    </button>
                  </li>
                ))}
              </ul>
              <button className="btn btn-secondary" onClick={addIsland}>
                Add island
              </button>
              <h3 className="cat-title">Soffits</h3>
              {(design.soffits ?? []).map((so, i) => {
                const len = wallLength(design.room, so.wall);
                const upd = (patch: Partial<Soffit>) => apply((d) => ({ ...d, soffits: (d.soffits ?? []).map((x) => (x.id === so.id ? { ...x, ...patch } : x)) }));
                return (
                  <div key={so.id} className="mep-selected stack">
                    <div className="insp-head"><b>Soffit {i + 1}</b><span className="muted">{wallLabel(design.room, so.wall)}</span></div>
                    <label className="field">
                      <span className="field-label">Wall</span>
                      <select className="input" value={so.wall} onChange={(e) => upd(newSoffit({ ...design, soffits: [] }, e.target.value, so.id))}>
                        {roomShape(design.room).walls.filter((w) => !w.open).map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
                      </select>
                    </label>
                    <div className="grid2">
                      <LengthInput id={`so-a-${so.id}`} label="From left end" value={so.s0} min={0} max={so.s1 - 1} onChange={(v) => upd({ s0: v })} />
                      <LengthInput id={`so-b-${so.id}`} label="To" value={so.s1} min={so.s0 + 1} max={len} onChange={(v) => upd({ s1: v })} />
                      <LengthInput id={`so-d-${so.id}`} label="Depth from the wall" value={so.depth} min={1} max={60} onChange={(v) => upd({ depth: v })} />
                      <LengthInput id={`so-h-${so.id}`} label="Bottom above the floor" value={so.bottom} min={24} max={design.room.ceiling - 1} onChange={(v) => upd({ bottom: v })} />
                    </div>
                    <button className="btn btn-secondary" onClick={() => apply((d) => ({ ...d, soffits: (d.soffits ?? []).filter((x) => x.id !== so.id) }))}>Remove soffit</button>
                  </div>
                );
              })}
              <button className="btn btn-secondary" onClick={() => {
                const wall = isWall(design.room, activeRunValid) ? activeRunValid : roomShape(design.room).walls.find((w) => !w.open)?.id;
                if (!wall) return;
                apply((d) => ({ ...d, soffits: [...(d.soffits ?? []), newSoffit(d, wall, uid())] }));
              }}>
                Add soffit on {isWall(design.room, activeRunValid) ? wallLabel(design.room, activeRunValid) : "a wall"}
              </button>

              <h3 className="cat-title">Demolition: what comes out</h3>
              {DEMO_ITEMS.map((x) => (
                <label key={x} className="wiz-check">
                  <input type="checkbox" checked={design.demo?.remove.includes(x) ?? false}
                    onChange={(e) => apply((d) => {
                      const now = new Set(d.demo?.remove ?? []);
                      if (e.target.checked) now.add(x); else now.delete(x);
                      return { ...d, demo: { ...(d.demo ?? {}), remove: DEMO_ITEMS.filter((y) => now.has(y)) } };
                    })} />
                  {x}
                </label>
              ))}
              <label className="field">
                <span className="field-label">Other demolition notes</span>
                <textarea className="input" rows={3} value={design.demo?.notes ?? ""}
                  onChange={(e) => apply((d) => ({ ...d, demo: { remove: d.demo?.remove ?? [], notes: e.target.value } }))} />
              </label>
              </div>
              </details>
            </div>
          )}

          {tab === "print" && (
            <div className="panel-scroll stack">
              <button className="btn btn-primary btn-fill" onClick={() => setPreviewing(true)}>Preview and print</button>
              {(
                [
                  ["customer_name", "Customer name"],
                  ["customer_phone", "Phone"],
                  ["customer_address", "Job address"],
                  ["designer_name", "Designer"],
                ] as [keyof Meta, string][]
              ).map(([k, label]) => (
                <label key={k} className="field">
                  <span className="field-label">{label}</span>
                  <input className="input" value={meta[k] ?? ""} onChange={(e) => setMeta((m) => ({ ...m, [k]: e.target.value || null }))} />
                </label>
              ))}
              <label className="field">
                <span className="field-label">Room name (on the drawings)</span>
                <input className="input" value={design.roomName ?? ""} placeholder={ROOM_NAME[roomTypeOf(design)]}
                  onChange={(e) => apply((d) => ({ ...d, roomName: e.target.value }))} />
              </label>
              <label className="field">
                <span className="field-label">Which wall faces north?</span>
                <select className="input" value={design.northWall ?? roomShape(design.room).walls[0]?.id ?? ""}
                  onChange={(e) => apply((d) => ({ ...d, northWall: e.target.value }))}>
                  {roomShape(design.room).walls.map((w) => <option key={w.id} value={w.id}>{w.label}{w.open ? " (open)" : ""}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Notes for the drawings</span>
                <textarea className="input" rows={5} value={meta.notes ?? ""} onChange={(e) => setMeta((m) => ({ ...m, notes: e.target.value || null }))} />
              </label>
              <OrderItems design={design} apply={apply} />
              {uploadPhoto && <PhotosPanel design={design} apply={apply} uploadPhoto={uploadPhoto} flash={flash} />}
            </div>
          )}

          {tab === "mep" && (
            <MepPanel show={mepShow} setShow={setMepShow} design={design} apply={apply} selectedId={mepSel} setSelectedId={setMepSel}
              wall={isWall(design.room, activeRunValid) ? activeRunValid : null} flash={flash} />
          )}

          {tab === "finishes" && (
            <div className="panel-scroll stack">
              <DesignColors design={design} catalog={activeCatalog} cabinetLines={cabinetLines} lineId={designLineId} apply={apply} onLine={switchLine} />
              <FinishPanel design={design} catalog={catalog} apply={apply} />
            </div>
          )}

          {STEPS.findIndex(([t]) => t === tab) < STEPS.length - 1 && (
            <button className="btn btn-primary step-next" onClick={() => openStep(STEPS[STEPS.findIndex(([t]) => t === tab) + 1][0])}>
              Next: {STEPS[STEPS.findIndex(([t]) => t === tab) + 1][1]}
            </button>
          )}
        </aside>

        {/* ---------- canvas ---------- */}
        <main className="canvas">
          <div className="view-tabs">
            {drawing ? (
              <span className="view-tabs-title">Drawing the walls</span>
            ) : (
              <>
                <button className={`chip ${viewValid === "plan" ? "chip-on" : ""}`} onClick={() => setView("plan")}>
                  Top view
                </button>
                <button className={`chip ${viewValid === "3d" ? "chip-on" : ""}`} onClick={() => setView("3d")}>
                  3D view
                </button>
                {runs.map((r) => (
                  <button
                    key={r.id}
                    className={`chip ${viewValid === r.id ? "chip-on" : ""}`}
                    onClick={() => {
                      setView(r.id);
                      setActiveRun(r.id);
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </>
            )}
          </div>
          {(selectedIds.size > 0 || hasClip) && !drawing && (
            <div className="sel-bar" role="toolbar" aria-label="Selected pieces">
              {selectedIds.size > 0 && <span className="sel-count">{selectedIds.size} selected</span>}
              {selectedIds.size > 0 && <button className="btn btn-secondary" onClick={duplicateSelection}>Duplicate</button>}
              {selectedIds.size > 0 && <button className="btn btn-secondary" onClick={copySelectionToClip}>Copy</button>}
              {hasClip && <button className="btn btn-secondary" onClick={pasteFromClip}>Paste</button>}
              {(selectedIsland || (selectedItem && itemRun(design, selectedItem))) && !multi && (
                <>
                  <button className="btn btn-secondary" onClick={() => turnSelection(-15)} title="Turn left 15 degrees">Turn left</button>
                  <button className="btn btn-secondary" onClick={() => turnSelection(15)} title="Turn right 15 degrees">Turn right</button>
                </>
              )}
              {selectedIds.size > 0 && <button className="btn btn-secondary sel-delete" onClick={removeSelected}>Delete</button>}
              {selectedIds.size > 0 && <button className="btn btn-ghost" onClick={() => setSelectedId(null)}>Done</button>}
            </div>
          )}
          <div className="canvas-stage"
            onDragOver={(e) => { if (e.dataTransfer.types.includes("text/x-product")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
            onDrop={dropProduct}>
            {drawing ? (
              <DrawRoom room={design.room} minWalls={minWalls} onFinish={finishDrawing} onCancel={() => setDrawing(false)} flash={flash} />
            ) : viewValid === "3d" ? (
              <View3DPanel design={design} catalog={catalog} apply={apply} />
            ) : viewValid === "plan" ? (
              <div ref={stageRef} className="stage-scale" onPointerDown={(e) => { if (e.target === e.currentTarget) { if (tab === "mep") setMepSel(null); else setSelectedId(null); } }}>
              <PlanView
                toScale={48}
                zoom={zoom}
                design={design}
                catalog={catalog}
                selectedId={selectedId}
                selectedIds={selectedIds}
                box={box}
                problemIds={problemIds}
                selectedRun={activeRunValid}
                onTargetDown={tab === "mep" ? undefined : (e, t) => handleTargetDown("plan", e, t)}
                onBackgroundDown={tab === "mep" ? () => setMepSel(null) : handleBackgroundDown}
                mep={tab === "mep" ? { items: mepOf(design).items.filter((m) => mepShown(m, mepShow)), selectedId: mepSel, onDown: startMepDrag } : undefined}
                className="stage-true"
              />
              </div>
            ) : (
              <ElevationView
                design={design}
                catalog={catalog}
                run={viewValid}
                selectedId={selectedId}
                selectedIds={selectedIds}
                problemIds={problemIds}
                onTargetDown={(e, t) => handleTargetDown("elev", e, t)}
                onBackgroundDown={() => setSelectedId(null)}
                className="stage-svg"
              />
            )}
          </div>
          <div className="canvas-foot">
            {notice && <div className="notice">{notice}</div>}
            <div className="foot-row">
              {viewValid === "plan" && !drawing && (
                <span className="foot-scale">
                  <b>{'Scale: 1/4" = 1\'-0"'}</b>
                  <span className="zoom" role="group" aria-label="Zoom">
                    <button onClick={() => zoomTo((z) => z / 1.25)} disabled={zoom <= ZOOM_MIN} aria-label="Zoom out">&minus;</button>
                    <button className="zoom-pct" onClick={() => zoomTo(() => 1)} title="Back to 100%">{Math.round(zoom * 100)}%</button>
                    <button onClick={() => zoomTo((z) => z * 1.25)} disabled={zoom >= ZOOM_MAX} aria-label="Zoom in">+</button>
                    <button onClick={zoomFit}>Fit</button>
                  </span>
                </span>
              )}
              <button className="link-btn" onClick={() => setHelp((h) => !h)} aria-expanded={help}>{help ? "Hide shortcuts" : "Shortcuts"}</button>
            </div>
            {help && (
              <span className="muted">
                Drag a piece a foot off its wall to stand it on the floor; the grip behind it, or R, turns it. Arrow keys nudge 1/2&quot; (Shift for 3&quot;).
                Shift-click or drag a box to pick several. Delete removes. Ctrl/Cmd+C copies, V pastes, D duplicates, Z undoes.
              </span>
            )}
          </div>
        </main>

        {/* ---------- inspector ---------- */}
        <aside className="panel panel-right">
          {multi && (
            <p className="muted" style={{ margin: "0 0 12px" }}>
              {selectedIds.size} selected
            </p>
          )}
          {selectedId && (
            <button className="btn btn-ghost btn-small insp-back" onClick={() => setSelectedId(null)}>{problems.length ? `Back to the list (${problems.length} to fix)` : "Done"}</button>
          )}
          {selectedItem ? (
            <ItemInspector
              key={selectedItem.id}
              item={selectedItem}
              design={design}
              catalog={activeCatalog}
              runs={runs}
              update={(patch) => updateItem(selectedItem.id, patch)}
              swap={(p) => swapProduct(selectedItem, p)}
              remove={removeShown}
              lift={() => liftOntoFloor(selectedItem)}
              turn={(angle) => {
                const run = itemRun(design, selectedItem);
                if (run) apply((d) => turnRun(d, run.id, angle));
              }}
              duplicate={() => {
                const copy: PlacedItem = { ...selectedItem, id: uid() };
                copy.offset = firstFreeOffset(design, copy.run, copy.width, [copy.mountHeight, copy.mountHeight + copy.height]);
                apply((d) => ({ ...d, items: [...d.items, copy] }));
                setSelectedId(copy.id);
              }}
            />
          ) : selectedOpening ? (
            <OpeningInspector key={selectedOpening.id} op={selectedOpening} design={design} update={(patch) => updateOpening(selectedOpening.id, patch)} remove={removeShown} />
          ) : selectedIsland ? (
            <IslandInspector
              key={selectedIsland.id}
              island={selectedIsland}
              update={(patch) => updateIsland(selectedIsland.id, patch)}
              turn={(angle) => apply((d) => turnRun(d, selectedIsland.id, angle))}
              remove={removeShown}
            />
          ) : (
            <div className="inspector">
              <div className="insp-head">
                <div className="insp-label">{problems.length ? `${problems.length} thing${problems.length === 1 ? "" : "s"} to fix` : design.items.length ? "Everything fits" : "Nothing placed yet"}</div>
              </div>
              {problems.length > 0 && (
                <ul className="list">
                  {problems.map((p, i) => <li key={i}><button className="list-btn problem-row" onClick={() => setSelectedId(p.ids[0])}>{p.message}</button></li>)}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>

      {previewing && (
        <div className="preview-back no-print" role="dialog" aria-modal="true" aria-label="Design package preview">
          <div className="preview-bar">
            <div>
              <div className="preview-title">Drawing set</div>
              <div className="muted">{paper === "tabloid" ? "11 x 17" : "Letter"} landscape. This is exactly what prints. Set your printer to the same paper size.</div>
            </div>
            <div className="preview-actions">
              <div className="chips" role="group" aria-label="Paper size">
                <button className={`chip ${paper === "tabloid" ? "chip-on" : ""}`} onClick={() => setPaper("tabloid")} title="The standard drawing sheet">
                  11 x 17
                </button>
                <button className={`chip ${paper === "letter" ? "chip-on" : ""}`} onClick={() => setPaper("letter")} title="For a quick handout">
                  Letter
                </button>
              </div>
              <button className="btn btn-secondary" onClick={() => setPreviewing(false)}>
                Close
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setPreviewing(false);
                  setPrinting(true);
                }}
              >
                Print / PDF
              </button>
            </div>
          </div>
          <div className="preview-scroll" ref={previewBody}>
            <div className="preview-stage" style={previewFit.w ? { width: previewFit.w * previewFit.k, height: previewFit.h * previewFit.k } : undefined}>
              <div className="preview-sheet" ref={previewSheet} style={{ transform: `scale(${previewFit.k})` }}>
                <PrintSheet record={record} catalog={catalog} paper={paper} />
              </div>
            </div>
          </div>
        </div>
      )}

      {starting && (
        <div className="preview-back wiz-back" role="dialog" aria-modal="true" aria-label="Start a design">
          <div className="wiz-body start">
            <h1 className="page-title">Start with your hand drawing</h1>
            <label className="wiz-choice start-choice start-upload">
              <b>Upload or take a photo of it</b>
              <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) setSketch(f); e.target.value = ""; }} />
            </label>
            <h2 className="start-or">No drawing? Design it here</h2>
            <div className="wiz-grid">
              {([["kitchen", "Kitchen", "Cabinets, appliances, counters"], ["bathroom", "Bathroom", "Shower or tub, toilet, vanity"], ["shower", "Shower only", "Size, tile, glass and plumbing"]] as const).map(([t, name, sub]) => (
                <button key={t} className="wiz-choice start-choice" onClick={() => startAs(t, true)}>
                  <b>{name}</b>
                  <span className="muted">{sub}</span>
                </button>
              ))}
            </div>
            <p className="muted">Or start with an empty room:{" "}
              {(["kitchen", "bathroom", "shower"] as const).map((t) => <button key={t} className="link-btn start-link" onClick={() => startAs(t, false)}>{ROOM_NAME[t]}</button>)}
            </p>
            <div><Link href={backHref} className="link-btn">Back to designs</Link></div>
          </div>
        </div>
      )}

      {sketch && (
        <DrawingUpload first={sketch} design={design} catalog={activeCatalog} uploadPhoto={uploadPhoto} onClose={() => setSketch(null)}
          onDone={(built, notes) => {
            apply(() => built);
            setAsked(true);
            setSketch(null);
            setTab("room");
            setView("plan");
            setSelectedId(null);
            setActiveRun("A");
            setFillNotes(["Your room is drawn to scale. Check the doors and windows, then add cabinets in step 2.", ...notes]);
          }} />
      )}

      {wizard && bath && (
        <BathWizard type={roomTypeOf(design) === "shower" ? "shower" : "bathroom"} design={design} catalog={activeCatalog} onClose={() => setWizard(false)}
          onDone={(built, notes) => {
            apply(() => built);
            setWizard(false);
            setTab("cabinets");
            setView("plan");
            setSelectedId(null);
            setActiveRun("A");
            setFillNotes([`Your ${kind} is laid out. Click any piece to change it.`, ...notes]);
          }} />
      )}

      {wizard && !bath && (
        <KitchenWizard design={design} catalog={activeCatalog} onClose={() => setWizard(false)}
          onDone={(built, notes) => {
            apply(() => ({ ...built, roomType: "kitchen" }));
            setWizard(false);
            setTab("cabinets");
            setView("plan");
            setSelectedId(null);
            setFillNotes(["Your kitchen is laid out. Drag any piece to move it, click one to change it, or use Fill on a wall.", ...notes]);
          }} />
      )}

      {printing && (
        <div className="print-only">
          <PrintSheet record={record} catalog={catalog} paper={paper} />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ProductPicker({
  catalog,
  lines,
  lineId,
  onLine,
  search,
  onSearch,
  onAdd,
  target,
  bath,
}: {
  catalog: Catalog;
  lines: ProductLine[];
  lineId: string | null;
  onLine: (id: string) => void;
  search: string;
  onSearch: (s: string) => void;
  onAdd: (p: Product) => void;
  target: string;
  bath: boolean;
}) {
  const [open, setOpen] = useState<Set<Category | "ready">>(new Set(bath ? ["fixture", "ready"] : ["base"]));
  const [size, setSize] = useState<number | null>(null);
  const q = search.trim().toLowerCase();
  const inLine = catalog.products.filter((p) => p.line_id === lineId || p.category === "appliance" || p.line_id === FIXTURE_LINE || p.line_id === VANITY_LINE);
  const matches = q
    ? inLine.filter((p) => p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q))
    : inLine;
  const sorted = [...matches].sort((a, b) => a.sort - b.sort || a.sku.localeCompare(b.sku, undefined, { numeric: true }));
  const line = catalog.lines.find((l) => l.id === lineId);

  return (
    <div className="panel-scroll">
      {lines.length > 1 && <label className="field">
        <span className="field-label">Show cabinets from</span>
        <select className="input" value={lineId ?? ""} onChange={(e) => onLine(e.target.value)}>
          {lines.map((l) => (
            <option key={l.id} value={l.id}>
              {lineTitle(catalog, l)}
            </option>
          ))}
        </select>
      </label>}
      <input className="input" type="search" placeholder="Search SKU or name, e.g. W3036" value={search} onChange={(e) => onSearch(e.target.value)} aria-label="Search products" />
      {!lines.length && <p className="muted">No cabinets in the catalog yet. An admin can add them under Catalog &gt; Import.</p>}
      {(bath ? BATH_GROUPS : KITCHEN_GROUPS).map((cat) => {
        const picks = cat === "fixture" && !q;
        const ready = cat === "ready";
        const list = ready ? sorted.filter((p) => p.line_id === VANITY_LINE && (q || !size || vanitySize(p) === size)) : sorted.filter((p) => p.category === cat && p.line_id !== VANITY_LINE && (!picks || FIXTURE_PICKS.includes(p.id)));
        if (!list.length) return null;
        const isOpen = q !== "" || open.has(cat);
        return (
          <section key={cat} className="cat-group">
            <button
              className="cat-title cat-toggle"
              aria-expanded={isOpen}
              onClick={() =>
                setOpen((s) => {
                  const n = new Set(s);
                  if (n.has(cat)) n.delete(cat);
                  else n.add(cat);
                  return n;
                })
              }
            >
              <span>{ready ? "Finished vanities" : cat === "vanity" ? "Vanity cabinets" : CATEGORY_LABEL[cat]}</span>
              <span className="muted">
                {list.length} {isOpen ? "\u2212" : "+"}
              </span>
            </button>
            {isOpen && ready && !q && (
              <div className="chips chips-sizes" role="group" aria-label="Vanity width" style={{ marginBottom: 8 }}>
                {[null, ...VANITY_SIZES].map((s) => (
                  <button key={s ?? "all"} className={`chip chip-size ${size === s ? "chip-on" : ""}`} aria-pressed={size === s} onClick={() => setSize(s)}>{s ? `${s}"` : "All"}</button>
                ))}
              </div>
            )}
            {isOpen && (
              <div className="prod-list">
                {list.map((p) => (
                  <button key={p.id} className="prod-row" onClick={() => onAdd(p)} draggable={p.placeable}
                    onDragStart={(e) => { e.dataTransfer.setData("text/x-product", p.id); e.dataTransfer.effectAllowed = "copy"; }}
                    title={`${p.description ?? p.name}\n${p.placeable ? `Click to add to ${target}, or drag it onto a wall` : "Click to add to the order list"}`}>
                    {p.category === "fixture" && !ready ? <span className="prod-fixture">{picks ? PICK_NAME[p.id] : p.name}</span> : <>
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image_url} alt="" className="prod-thumb" loading="lazy" />
                    ) : (
                      <span className="prod-thumb prod-thumb-empty">{p.sku.slice(0, 3)}</span>
                    )}
                    <span className="prod-text">
                      <span className="prod-sku">{ready ? p.name.split(" vanity, ")[0] : p.sku}</span>
                      <span className="prod-name">{ready ? p.name.split(" vanity, ")[1] : p.name}</span>
                    </span>
                    <span className="prod-dims tabular">{dims(p)}</span>
                    </>}
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {q && !sorted.length && <p className="muted">Nothing in {lineTitle(catalog, line)} matches &quot;{search}&quot;.</p>}
    </div>
  );
}

function Swatch({ color, image, size = 22 }: { color: string; image: string | null; size?: number }) {
  return <span className="swatch" style={{ width: size, height: size, background: image ? `center / cover url(${image})` : color }} />;
}

function ItemInspector({
  item,
  design,
  catalog,
  runs,
  update,
  swap,
  remove,
  duplicate,
  lift,
  turn,
}: {
  item: PlacedItem;
  design: DesignData;
  catalog: Catalog;
  runs: { id: string; label: string; wall: boolean; open: boolean }[];
  update: (p: Partial<PlacedItem>) => void;
  swap: (p: Product) => void;
  remove: () => void;
  duplicate: () => void;
  lift: () => void;
  turn: (angle: number) => void;
}) {
  const product = catalog.products.find((p) => p.id === item.productId);
  const line = catalog.lines.find((l) => l.id === product?.line_id);
  // other sizes of the same kind of piece in the same line, for a one-click swap
  const siblings = product
    ? catalog.products
        .filter((p) => p.line_id === product.line_id && p.style === product.style && p.category === product.category && p.placeable && p.width !== null && (p.style !== "ready_vanity" || collection(p) === collection(product)))
        .sort((a, b) => (a.height ?? 0) - (b.height ?? 0) || (a.width ?? 0) - (b.width ?? 0) || a.sku.localeCompare(b.sku))
    : [];
  const frame = runFrame(design, item.run);
  const wallHung = item.mountHeight > 0;
  const onFloorRun = itemRun(design, item);
  const alone = standsAlone(design, item);
  const top = cabinetTop(design);
  const atTheTop = Math.abs(item.mountHeight + item.height - top) < 0.01;
  // the top the other wall cabinets on this run line up at, if they agree on one
  const otherTops = design.items.filter((i) => i.id !== item.id && i.run === item.run && i.category === "wall" && i.mountHeight > 0).map((i) => i.mountHeight + i.height);
  const neighborTop = otherTops.length ? Math.max(...otherTops) : null;
  const hasDoors = (item.category !== "fixture" || (item.style === "shower" && ["door", "open"].includes(item.shower?.entry ?? "door"))) && !["drawer_base", "range", "dishwasher", "hood", "filler", "panel", "open_shelf", "wine_rack", "plate_rack"].includes(item.style);
  const isSided = ["blind_corner_base", "wall_blind_corner", "lazy_susan", "vanity_combo"].includes(item.style);
  const rightGap = frame && frame.kind === "wall" ? frame.length - item.offset - item.width : null;
  const lineFinishes = catalog.finishes.filter((f) => f.line_id === product?.line_id);
  const otherFinishes = catalog.finishes.filter((f) => f.line_id !== product?.line_id);

  return (
    <div className="inspector">
      <div className="insp-head">
        <div className="insp-label">{itemLabel(item)}</div>
        <div className="muted">
          {item.name}
          {line ? ` · ${lineTitle(catalog, line)}` : item.lineName ? ` · ${item.lineName}` : ""}
        </div>
        {product?.description && <div className="insp-desc">{product.description}</div>}
      </div>

      <label className="field">
        <span className="field-label">Location</span>
        <select
          className="input"
          value={item.run}
          onChange={(e) => {
            const run = e.target.value;
            const offset = firstFreeOffset({ ...design, items: design.items.filter((i) => i.id !== item.id) }, run, item.width, [item.mountHeight, item.mountHeight + item.height]);
            update({ run, offset });
          }}
        >
          {runs
            .filter((r) => r.id === item.run || (r.wall && !r.open) || !wallHung)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
        </select>
      </label>

      {onFloorRun ? (
        <div className="field">
          <span className="field-label">{alone ? "Angle on the floor" : `Angle (turns all of ${onFloorRun.name})`}</span>
          <AngleInput id="it-ang" value={onFloorRun.rotation} onChange={turn} />
        </div>
      ) : (
        !wallHung && (
          <div className="field">
            <button className="btn btn-secondary" onClick={lift}>
              Put on the open floor
            </button>
          </div>
        )
      )}

      {siblings.length > 1 && (
        <div className="field">
          <span className="field-label">{item.style === "ready_vanity" ? "Same collection" : "Other sizes"}</span>
          <div className="chips">
            {siblings.map((p) => (
              <button
                key={p.id}
                className={`chip chip-size ${p.id === item.productId ? "chip-on" : ""}`}
                onClick={() => swap(p)}
                title={`${p.name}: ${dims(p)}`}
              >
                {p.style === "ready_vanity" ? p.name.replace(" vanity", "") : p.category === "fixture" ? `${p.width} x ${p.style === "mirror" ? p.height : p.depth}` : p.sku}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid2">
        {!(onFloorRun && alone) && (
          <LengthInput id="it-off" label="From left end" value={item.offset} onChange={(v) => update({ offset: v })} hint={rightGap !== null ? `${fmtIn(rightGap)} to right end` : undefined} />
        )}
        <LengthInput id="it-w" label="Exact width" value={item.width} min={0.5} max={120} onChange={(v) => update({ width: v })} />
        <LengthInput id="it-d" label="Depth" value={item.depth} min={0.5} max={item.category === "fixture" ? 96 : 48} onChange={(v) => update({ depth: v })} />
        {wallHung ? (
          <LengthInput id="it-m" label="Floor to bottom" value={item.mountHeight} min={1} max={design.room.ceiling} maxIs="the ceiling height" onChange={(v) => update({ mountHeight: v })} />
        ) : (
          <LengthInput id="it-h" label="Height" value={item.height} min={1} max={design.room.ceiling} maxIs="the ceiling height" onChange={(v) => update({ height: v })} />
        )}
      </div>

      <FixtureInspector item={item} design={design} update={update} />

      {doorReach(item) && (
        <div className="grid2">
          <LengthInput
            id="it-door"
            label="Depth with the door open"
            value={item.depth + doorReach(item)!.reach}
            min={item.depth + 1}
            max={120}
            onChange={(v) => update({ doorOpen: v })}
            hint={doorReach(item)!.typical ? "Typical size. Type the one on the spec sheet." : "From the spec sheet"}
          />
        </div>
      )}

      {wallHung && item.style !== "ready_vanity" && (
        <div className="field">
          <span className="field-label">Top of the piece</span>
          <div className="chips">
            <button className={`chip ${atTheTop ? "chip-on" : ""}`} onClick={() => update({ mountHeight: Math.max(0, top - item.height) })}>
              {design.crown ? "Up under the crown" : "Flush with ceiling"}
            </button>
            {neighborTop !== null && (
              <button className={`chip ${Math.abs(item.mountHeight + item.height - neighborTop) < 0.01 ? "chip-on" : ""}`} onClick={() => update({ mountHeight: Math.max(0, neighborTop - item.height) })}>
                Line up with the others
              </button>
            )}
          </div>
          <p className="muted">
            Top is {fmtIn(item.mountHeight + item.height)} off the floor. Ceiling is {fmtIn(design.room.ceiling)}
            {design.crown ? `, less ${fmtIn(design.crown)} of crown` : ""}.
          </p>
        </div>
      )}

      {(hasDoors || isSided) && (
        <div className="field">
          <span className="field-label">
            {item.style === "vanity_combo" ? "Drawer side" : isSided ? "Corner (blind) side" : item.style === "shower" ? "Way in at the" : "Hinge side (single door)"}
          </span>
          <div className="chips">
            {(["left", "right"] as const).map((h) => (
              <button key={h} className={`chip ${item.hinge === h ? "chip-on" : ""}`} onClick={() => update({ hinge: h })}>
                {h === "left" ? "Left" : "Right"}
              </button>
            ))}
          </div>
        </div>
      )}

      {item.category !== "appliance" && item.category !== "fixture" && (
        <div className="field">
          <span className="field-label">Color</span>
          <div className="swatch-grid">
            <button className={`swatch-btn ${item.finishId === null ? "swatch-on" : ""}`} onClick={() => update({ finishId: null })}>
              <span className="swatch swatch-default">All</span>
              <span>Same as design</span>
            </button>
            {(lineFinishes.length ? lineFinishes : otherFinishes).map((f) => (
              <button key={f.id} className={`swatch-btn ${item.finishId === f.id ? "swatch-on" : ""}`} onClick={() => update({ finishId: f.id })}>
                <Swatch color={f.color_hex} image={f.image_url} />
                <span>{f.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="insp-actions">
        <button className="btn btn-secondary" onClick={duplicate}>
          Duplicate
        </button>
        <button className="btn btn-danger" onClick={remove}>
          Remove
        </button>
      </div>
    </div>
  );
}

function OpeningInspector({ op, design, update, remove }: { op: Opening; design: DesignData; update: (p: Partial<Opening>) => void; remove: () => void }) {
  const len = wallLength(design.room, op.wall);
  return (
    <div className="inspector">
      <div className="insp-head">
        <div className="insp-label">{op.type === "door" ? "Door" : op.type === "window" ? "Window" : "Open doorway"}</div>
        <div className="muted">{wallLabel(design.room, op.wall)}</div>
      </div>
      <label className="field">
        <span className="field-label">Wall</span>
        <select className="input" value={op.wall} onChange={(e) => update({ wall: e.target.value, offset: 0 })}>
          {roomShape(design.room)
            .walls.filter((w) => !w.open || w.id === op.wall)
            .map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
        </select>
      </label>
      <div className="grid2">
        <LengthInput id="op-off" label="From left end" value={op.offset} min={0} max={len} onChange={(v) => update({ offset: v })} hint={`${fmtIn(len - op.offset - op.width)} to right end`} />
        <LengthInput id="op-w" label="Width" value={op.width} min={6} max={len} onChange={(v) => update({ width: v })} />
        <LengthInput id="op-h" label="Height" value={op.height} min={6} max={design.room.ceiling} maxIs="the ceiling height" onChange={(v) => update({ height: v })} />
        {op.type === "window" && <LengthInput id="op-s" label="Floor to sill" value={op.sill} min={0} max={design.room.ceiling} maxIs="the ceiling height" onChange={(v) => update({ sill: v })} />}
      </div>
      <div className="field">
        <span className="field-label">For the construction plan</span>
        <div className="chips">
          {(["existing", "new", "close"] as const).map((st) => (
            <button key={st} className={`chip ${(op.status ?? "existing") === st ? "chip-on" : ""}`} onClick={() => update({ status: st === "existing" ? undefined : st })}>
              {st === "existing" ? "Existing, stays" : st === "new" ? "New" : "Existing, to close up"}
            </button>
          ))}
        </div>
      </div>
      {op.type === "door" && (
        <div className="field">
          <span className="field-label">Hinge side (facing the wall)</span>
          <div className="chips">
            {(["left", "right"] as const).map((h) => (
              <button key={h} className={`chip ${op.hinge === h ? "chip-on" : ""}`} onClick={() => update({ hinge: h })}>
                {h === "left" ? "Left" : "Right"}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="insp-actions">
        <button className="btn btn-danger" onClick={remove}>
          Remove
        </button>
      </div>
    </div>
  );
}

/** Any angle in degrees, with the four square angles and 15 degree steps one click away. */
function AngleInput({ id, value, onChange }: { id: string; value: number; onChange: (angle: number) => void }) {
  const [text, setText] = useState("");
  const shown = text === "" ? String(Math.round(wrapAngle(value) * 10) / 10) : text;
  return (
    <div className="angle-row">
      <input
        id={id}
        className="input angle-input"
        inputMode="decimal"
        value={shown}
        onChange={(e) => {
          setText(e.target.value);
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        onBlur={() => setText("")}
        aria-label="Angle in degrees"
      />
      <span className="angle-deg">{"°"}</span>
      <div className="chips">
        <button className="chip" onClick={() => onChange(value - 15)} title="Turn 15 degrees counter-clockwise">
          {"↺ 15"}
        </button>
        <button className="chip" onClick={() => onChange(value + 15)} title="Turn 15 degrees clockwise">
          {"↻ 15"}
        </button>
        {[0, 90, 180, 270].map((a) => (
          <button key={a} className={`chip ${Math.abs(angleGap(value, a)) < 0.5 ? "chip-on" : ""}`} onClick={() => onChange(a)}>
            {a}
            {"°"}
          </button>
        ))}
      </div>
    </div>
  );
}

function IslandInspector({ island, update, turn, remove }: { island: Island; update: (p: Partial<Island>) => void; turn: (angle: number) => void; remove: () => void }) {
  return (
    <div className="inspector">
      <div className="insp-head">
        <div className="insp-label">{island.name}</div>
      </div>
      <label className="field">
        <span className="field-label">Name</span>
        <input className="input" value={island.name} onChange={(e) => update({ name: e.target.value || "Island" })} />
      </label>
      <div className="field">
        <span className="field-label">Angle</span>
        <AngleInput id="is-ang" value={island.rotation} onChange={turn} />
      </div>
      <div className="insp-actions">
        <button className="btn btn-danger" onClick={remove}>
          Remove {island.name}
        </button>
      </div>
    </div>
  );
}

function DesignColors({
  design,
  catalog,
  cabinetLines,
  lineId,
  apply,
  onLine,
}: {
  design: DesignData;
  catalog: Catalog;
  cabinetLines: ProductLine[];
  lineId: string | null;
  apply: (fn: (d: DesignData) => DesignData) => void;
  onLine: (id: string) => void;
}) {
  const lineFinishes = catalog.finishes.filter((f) => f.line_id === lineId);
  const finishes = lineFinishes.length ? lineFinishes : catalog.finishes;
  const finishId = design.finishId && finishes.some((f) => f.id === design.finishId) ? design.finishId : (finishes[0]?.id ?? null);
  const counterId = design.countertopId ?? catalog.countertops[0]?.id ?? null;
  return (
    <>
      {cabinetLines.length > 0 && (
        <label className="field">
          <span className="field-label">Cabinet line</span>
          <select
            className="input"
            value={lineId ?? ""}
            onChange={(e) => onLine(e.target.value)}
          >
            {cabinetLines.map((l) => (
              <option key={l.id} value={l.id}>
                {lineTitle(catalog, l)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="field">
        <span className="field-label">Cabinet color</span>
        <div className="swatch-grid">
          {finishes.map((f) => (
            <button key={f.id} className={`swatch-btn ${finishId === f.id ? "swatch-on" : ""}`} onClick={() => apply((d) => ({ ...d, finishId: f.id, lineId: d.lineId ?? f.line_id }))}>
              <Swatch color={f.color_hex} image={f.image_url} />
              <span>{f.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="field-label">Crown molding on the wall cabinets</span>
        <LengthInput
          id="d-crown"
          label="Crown height (0 for none)"
          value={design.crown ?? 0}
          min={0}
          max={12}
          onChange={(v) => apply((d) => setCrown(d, v))}
        />
        {design.items.some((i) => i.category === "wall" && i.mountHeight > 0 && Math.abs(i.mountHeight + i.height - (design.room.ceiling - (design.crown ?? 0))) > 0.01) && (
          <button className="btn btn-secondary" onClick={() => apply((d) => levelWallCabinets(d, d.room.ceiling - (d.crown ?? 0)))}>
            Take every wall cabinet to the top
          </button>
        )}
      </div>
      <div className="field">
        <span className="field-label">Countertop</span>
        <div className="swatch-grid">
          {catalog.countertops.map((c) => (
            <button key={c.id} className={`swatch-btn ${counterId === c.id ? "swatch-on" : ""}`} onClick={() => apply((d) => ({ ...d, countertopId: c.id }))}>
              <Swatch color={c.color_hex} image={c.image_url} />
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** Molding, trays and other pieces ordered with the job but not drawn. */
function OrderItems({ design, apply }: { design: DesignData; apply: (fn: (d: DesignData) => DesignData) => void }) {
  if (!design.extras.length) return null;
  return (
        <div className="field">
          <span className="field-label">Order items (not drawn)</span>
          <ul className="extras">
            {design.extras.map((x) => (
              <li key={x.id}>
                <span className="extras-name">
                  <b>{x.code}</b> {x.name}
                </span>
                <span className="extras-qty">
                  <button className="chip" aria-label={`One less ${x.code}`} onClick={() => apply((d) => ({ ...d, extras: d.extras.map((e) => (e.id === x.id ? { ...e, qty: Math.max(1, e.qty - 1) } : e)) }))}>
                    {"\u2212"}
                  </button>
                  <span className="tabular">{x.qty}</span>
                  <button className="chip" aria-label={`One more ${x.code}`} onClick={() => apply((d) => ({ ...d, extras: d.extras.map((e) => (e.id === x.id ? { ...e, qty: e.qty + 1 } : e)) }))}>
                    +
                  </button>
                  <button className="chip" aria-label={`Remove ${x.code}`} onClick={() => apply((d) => ({ ...d, extras: d.extras.filter((e) => e.id !== x.id) }))}>
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
  );
}

function PhotosPanel({
  design,
  apply,
  uploadPhoto,
  flash,
}: {
  design: DesignData;
  apply: (fn: (d: DesignData) => DesignData) => void;
  uploadPhoto: (file: File) => Promise<string>;
  flash: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="stack">
      <h3 className="cat-title">Photos</h3>
      <label className="btn btn-secondary">
        {busy ? "Uploading..." : "Add photos"}
        <input
          type="file"
          accept="image/*"
          multiple
          hidden
          disabled={busy}
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (!files.length) return;
            setBusy(true);
            try {
              for (const f of files) {
                const url = await uploadPhoto(f);
                apply((d) => ({ ...d, photos: [...d.photos, { id: uid(), url, caption: "" }] }));
              }
            } catch {
              flash("A photo did not upload. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      <div className="photo-list">
        {design.photos.map((p) => (
          <div key={p.id} className="photo-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={p.caption || "Site photo"} />
            <input
              className="input"
              placeholder="Caption"
              value={p.caption}
              onChange={(e) => apply((d) => ({ ...d, photos: d.photos.map((x) => (x.id === p.id ? { ...x, caption: e.target.value } : x)) }))}
            />
            <button className="btn btn-ghost" onClick={() => apply((d) => ({ ...d, photos: d.photos.filter((x) => x.id !== p.id) }))}>
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function insideQuad(p: Vec, q: Vec[]): boolean {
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

/**
 * The 3D view and its controls. Turning and tilting are live; the angle is
 * saved with the design when the slider is let go, so the printed package
 * shows the same view.
 */
function View3DPanel({ design, catalog, apply }: { design: DesignData; catalog: Catalog; apply: (fn: (d: DesignData) => DesignData) => void }) {
  const saved: Camera3D = { ...DEFAULT_CAMERA, ...(design.view3d ?? {}) };
  const [live, setLive] = useState<Camera3D | null>(null);
  const cam = live ?? saved;
  const save = (next: Camera3D) => {
    setLive(null);
    apply((d) => ({ ...d, view3d: { turn: next.turn, tilt: next.tilt, look: next.look } }));
  };
  const slider = (key: "turn" | "tilt", label: string, min: number, max: number) => (
    <label>
      <span className="field-label">{label}</span>
      <input
        type="range" min={min} max={max} step={1} value={cam[key]}
        onChange={(e) => setLive({ ...cam, [key]: Number(e.target.value) })}
        onPointerUp={() => save(cam)} onKeyUp={() => save(cam)} onBlur={() => live && save(cam)}
      />
      <span className="tabular">{cam[key]}°</span>
    </label>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%" }}>
      <div className="view3d-controls">
        {slider("turn", "Turn", -180, 180)}
        {slider("tilt", "Tilt", 5, 75)}
        <span>
          <button className={`chip ${cam.look === "line" ? "chip-on" : ""}`} onClick={() => save({ ...cam, look: "line" })}>Line drawing</button>{" "}
          <button className={`chip ${cam.look === "color" ? "chip-on" : ""}`} onClick={() => save({ ...cam, look: "color" })}>Color</button>
        </span>
        <span>
          {[["Front left", 35], ["Front", 0], ["Front right", -35]].map(([l, t]) => (
            <button key={l} className="chip" onClick={() => save({ ...cam, turn: t as number })}>{l}</button>
          ))}
        </span>
      </div>
      <View3D design={design} catalog={catalog} cam={cam} className="stage-svg" />
    </div>
  );
}
