// Shared types for US Floor Design Studio.
// All lengths are in inches.

// "fixture" is for bathroom pieces that come with the program (src/lib/fixtures.ts), not from the catalog tables.
export type Category = "base" | "wall" | "tall" | "vanity" | "appliance" | "filler" | "panel" | "accessory" | "fixture";

/** What is being designed. Designs saved before bathrooms were added have none and are kitchens. */
export type RoomType = "kitchen" | "bathroom" | "shower";

export const CATEGORIES: Category[] = ["base", "wall", "tall", "vanity", "appliance", "filler", "panel", "accessory"];

// Style decides how a piece is drawn in the front view.
export type Style =
  | "base"
  | "drawer_base"
  | "sink_base"
  | "blind_corner_base"
  | "lazy_susan"
  | "open_shelf"
  | "wall"
  | "wall_blind_corner"
  | "wall_diagonal"
  | "wall_microwave"
  | "wine_rack"
  | "plate_rack"
  | "tall_pantry"
  | "tall_oven"
  | "vanity_combo"
  | "range"
  | "refrigerator"
  | "dishwasher"
  | "hood"
  | "filler"
  | "panel"
  | "accessory"
  | "toilet"
  | "bathtub"
  | "shower"
  | "pedestal_sink"
  | "ready_vanity"
  | "sink"
  | "mirror";

/** The styles a catalog product can have; the bathroom fixtures are built in. */
export const STYLES: Style[] = [
  "base", "drawer_base", "sink_base", "blind_corner_base", "lazy_susan", "open_shelf",
  "wall", "wall_blind_corner", "wall_diagonal", "wall_microwave", "wine_rack", "plate_rack",
  "tall_pantry", "tall_oven", "vanity_combo",
  "range", "refrigerator", "dishwasher", "hood", "filler", "panel", "accessory",
];

export type DoorStyle = "shaker" | "slab" | "raised";

export interface Manufacturer {
  id: string;
  name: string;
  website: string | null;
  notes: string | null;
  sort: number;
  active: boolean;
}

export interface ProductLine {
  id: string;
  manufacturer_id: string;
  name: string;
  construction: "framed" | "frameless" | "other";
  features: string | null;
  sort: number;
  active: boolean;
}

export interface Product {
  id: string;
  line_id: string;
  sku: string;
  name: string;
  description: string | null;
  category: Category;
  style: Style;
  width: number | null;
  height: number | null;
  depth: number | null;
  mount_height: number | null; // floor to bottom, for wall-hung pieces
  doors: number;
  drawers: number;
  shelves: number;
  split_height: number | null; // tall pieces built as two boxes: height of the lower box
  door_open: number | null; // appliances: depth with the door fully open, from the manufacturer's spec sheet
  placeable: boolean; // false for order-only accessories (molding, trays, panels for ends)
  image_url: string | null;
  source_url: string | null;
  sort: number;
  active: boolean;
}

export interface Finish {
  id: string;
  line_id: string | null;
  name: string;
  vendor: string | null;
  color_hex: string;
  image_url: string | null;
  source_url: string | null;
  door_style: DoorStyle;
  fill_mode: "color" | "photo"; // photo tiles the swatch picture over the cabinets
  sort: number;
  active: boolean;
}

export interface Countertop {
  id: string;
  name: string;
  color_hex: string;
  image_url: string | null;
  thickness: number;
  sort: number;
  active: boolean;
}

export interface Catalog {
  manufacturers: Manufacturer[];
  lines: ProductLine[];
  products: Product[];
  finishes: Finish[];
  countertops: Countertop[];
}

export type WallId = string;

export interface Wall {
  id: string; // stable id; the letter shown (A, B, C...) comes from the wall's position
  length: number;
  // Angle inside the room at the end of this wall, where it meets the next one, in degrees.
  // 90 is a normal corner, 270 the inside corner of an L, 135 an angled corner.
  corner: number;
  open?: boolean; // no wall here, the kitchen opens to another room
  // For the demolition and construction plan: a wall built new, or (on an open side) an existing wall taken out.
  status?: "existing" | "new" | "removed";
}

export interface Room {
  // Walls in order, clockwise around the room starting with Wall A (top of the top view, drawn left to right).
  // The last wall always closes the shape, so its length and the two corners around it are worked out.
  walls: Wall[];
  ceiling: number;
  wallThickness: number;
  // Direction of Wall A in the top view, degrees clockwise from pointing right. Only set for
  // rooms drawn with the mouse that have no straight top wall to start from.
  rotation?: number;
}

/**
 * A free standing run of cabinets: an island, a peninsula, or a single piece
 * lifted off a wall. It stands anywhere on the floor at any angle.
 */
export interface Island {
  id: string;
  name: string;
  x: number; // left end of the island's back line, in room coordinates
  y: number;
  rotation: number; // degrees clockwise from pointing right in the top view
  turned?: boolean; // turned by hand, so it keeps its angle next to a wall
  auto?: boolean; // made by dragging a piece off a wall; goes away when nothing is left on it
}

/**
 * A wall inside the room, drawn with the pencil. It stands anywhere, from one point to another along
 * its middle, and has two faces; each face is a run (geometry.ts), so doors, cabinets, mirrors and
 * outlets go on either side of it just as they do on a wall of the room.
 */
export interface Partition {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  thickness: number;
  // For the construction plan: built new, or here already.
  status?: "existing" | "new";
}

/**
 * Something written on the plan. "key": a numbered note, its text in the column beside the drawing; the
 * bubble is at x, y and the arrow points to tx, ty (no x: listed beside the drawing only). "text": words on
 * the drawing itself. "dim": a measured line from x, y to tx, ty.
 */
export interface PlanNote {
  id: string;
  kind: "key" | "text" | "dim";
  text: string;
  x?: number;
  y?: number;
  tx?: number;
  ty?: number;
}

export type OpeningType = "door" | "window" | "opening";

export interface Opening {
  id: string;
  wall: WallId;
  type: OpeningType;
  offset: number; // from the left end of the wall, standing in the room facing it
  width: number;
  height: number;
  sill: number; // windows only, floor to bottom of window
  hinge: "left" | "right"; // doors only
  // For the demolition and construction plan: an existing opening (the default), a new one, or an
  // existing one to be closed up. A closed one is solid wall in every drawing of the finished room.
  status?: "existing" | "new" | "close";
}

/** The doors, windows and openings of the finished room: everything but those being closed up. */
export const liveOpenings = (d: { openings: Opening[] }): Opening[] => d.openings.filter((o) => o.status !== "close");

/** A soffit (bulkhead) along a wall: from s0 to s1 along it, `depth` out from it, its bottom `bottom` above the floor. */
export interface Soffit {
  id: string;
  wall: string;
  s0: number;
  s1: number;
  depth: number;
  bottom: number;
}

/** How a shower, or the shower over a tub, is built. All heights are above the finished floor. */
export interface ShowerSpec {
  entry: "door" | "sliding" | "open" | "curtain";
  /** Clear width of the way in, for a hinged door or an open entry. */
  doorWidth: number;
  curb: boolean;
  drain: "center" | "linear";
  seat: "none" | "left" | "right" | "back";
  /** The wall with the valve and the shower head, facing the back wall from the entry. */
  plumbing: "left" | "right" | "back";
  handShower: boolean;
  headHeight: number;
  valveHeight: number;
  niche: { wall: "left" | "right" | "back"; width: number; height: number; bottom: number } | null;
  /** Top of the wall tile; null runs it to the ceiling. */
  tileTop: number | null;
  /** A side that is not against a wall of the room: glass, or a wall built for it. */
  left: "glass" | "wall";
  right: "glass" | "wall";
}

/** Where a tub's faucet stands. A freestanding tub usually has one that rises from the floor beside it. */
export interface TubFaucet {
  mount: "floor" | "wall" | "deck";
  side: "left" | "right" | "back" | "front";
  /** Where it was dragged to, from the middle of the tub: along the wall and out from it. Takes the place of `side`. */
  at?: { s: number; t: number };
}

export interface PlacedItem {
  id: string;
  productId?: string;
  cabinetId?: string; // designs made before the SKU catalog
  // Snapshot of the catalog piece, so a saved design keeps drawing the same
  // even if the catalog changes later.
  code: string; // SKU
  name: string;
  lineName?: string;
  category: Category;
  style: Style;
  run: string; // "A" | "B" | "C" | "D" or an island id
  offset: number;
  width: number;
  height: number;
  depth: number;
  mountHeight: number; // floor to bottom of the piece (0 for floor-standing)
  doors?: number;
  drawers?: number;
  splitHeight?: number | null;
  /** Appliances: depth with the door fully open, from the catalog when it was placed. */
  doorOpen?: number | null;
  finishId: string | null; // null means the design default
  hinge: "left" | "right";
  /** Tubs, toilets and sinks that are not white: the color on screen, as #rrggbb. */
  tint?: string;
  /** Showers, and tubs with a shower over them. */
  shower?: ShowerSpec | null;
  /** Tubs without a shower. */
  tubFaucet?: TubFaucet | null;
}

// Order-only items that are not drawn: molding, roll-out trays, panels, and so on.
export interface ExtraItem {
  id: string;
  productId: string;
  code: string;
  name: string;
  lineName: string;
  qty: number;
  finishId: string | null;
}

export interface DesignPhoto {
  id: string;
  url: string;
  caption: string;
}

export interface DesignData {
  version: 1;
  // Kitchen, bathroom or shower. Missing: a kitchen, or a design not started yet.
  roomType?: RoomType;
  room: Room;
  islands: Island[];
  openings: Opening[];
  items: PlacedItem[];
  lineId: string | null; // cabinet line the designer is working from
  finishId: string | null;
  // Crown molding on top of the wall cabinets. The cabinets stop this far below
  // the ceiling so the crown fits above them. 0 means no crown: they run flush
  // to the ceiling.
  crown: number;
  countertopId: string | null;
  photos: DesignPhoto[];
  fromDrawing?: boolean; // the room came from a photo of a hand drawing
  drawingUrl?: string; // that photo, kept for reference; never printed
  extras: ExtraItem[];
  // The 3D view: how it is turned and tilted, and line drawing or color. Printed as set.
  view3d?: { turn: number; tilt: number; look: "line" | "color" };
  // For the drawing set (K&B drawing standards): the room's name on the plan and
  // in the elevation titles ("KITCHEN"), and the wall that faces north. Elevations
  // start at the north wall and go clockwise; the north arrow points at it.
  // Missing: "Kitchen" and Wall A.
  roomName?: string;
  northWall?: string | null;
  // The electrical, lighting and plumbing plan (src/lib/mep.ts). Missing: nothing laid out yet.
  mep?: import("./mep").MepData;
  // The finish plan and schedule (src/lib/finishes.ts). Missing: no finishes chosen.
  finishes?: import("./finishes").FinishData;
  // The demolition and construction plan: what comes out, in plain words. Missing: nothing chosen.
  demo?: { remove: string[]; notes?: string };
  // Walls inside the room. Missing: none.
  partitions?: Partition[];
  // Notes and measurements on the plan. Missing: none.
  planNotes?: PlanNote[];
  // Soffits over the cabinets (src/lib/soffit.ts). Missing: none.
  soffits?: Soffit[];
}

export interface DesignRecord {
  id: string;
  name: string;
  customer_name: string | null;
  customer_phone: string | null;
  customer_address: string | null;
  designer_name: string | null;
  notes: string | null;
  data: DesignData;
  created_at: string;
  updated_at: string;
}

export function emptyDesign(roomType?: RoomType): DesignData {
  return {
    version: 1,
    ...(roomType ? { roomType } : {}),
    room: roomType === "bathroom" ? rectangleRoom(96, 60) : roomType === "shower" ? rectangleRoom(60, 66) : rectangleRoom(144, 120),
    islands: [],
    openings: [],
    items: [],
    lineId: null,
    finishId: null,
    crown: 0,
    countertopId: null,
    photos: [],
    extras: [],
  };
}

export function rectangleRoom(width: number, depth: number, ceiling = 96, wallThickness = 4.5): Room {
  return {
    walls: [
      { id: "A", length: width, corner: 90 },
      { id: "B", length: depth, corner: 90 },
      { id: "C", length: width, corner: 90 },
      { id: "D", length: depth, corner: 90 },
    ],
    ceiling,
    wallThickness,
  };
}

/** Designs saved before custom room shapes stored only width and depth. */
export function normalizeRoom(raw: unknown): Room {
  const r = (raw ?? {}) as Partial<Room> & { width?: number; depth?: number };
  const ceiling = typeof r.ceiling === "number" ? r.ceiling : 96;
  const wallThickness = typeof r.wallThickness === "number" ? r.wallThickness : 4.5;
  if (Array.isArray(r.walls) && r.walls.length >= 3) {
    return {
      walls: r.walls.map((w) => ({ id: String(w.id), length: Number(w.length) || 0, corner: Number(w.corner) || 90, ...(w.open ? { open: true } : {}), ...(w.status ? { status: w.status } : {}) })),
      ceiling,
      wallThickness,
      ...(typeof r.rotation === "number" && r.rotation !== 0 ? { rotation: r.rotation } : {}),
    };
  }
  return rectangleRoom(typeof r.width === "number" ? r.width : 144, typeof r.depth === "number" ? r.depth : 120, ceiling, wallThickness);
}
