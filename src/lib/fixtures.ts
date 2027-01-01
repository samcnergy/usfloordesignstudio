// Bathroom fixtures that come with the program: toilets, tubs, showers,
// pedestal sinks and mirrors, in common sizes. They are not tied to a maker;
// every size can be typed over on the piece once the real fixture is picked.
//
// They live here and not in the catalog tables, and are added to the catalog
// when the designer opens (withFixtures), so they work with every catalog.

import type { Catalog, PlacedItem, Product, ShowerSpec, Style, TubFaucet } from "./types";

import { READY_VANITIES, VANITY_PRODUCT_LINE } from "./ready-vanities";

export const FIXTURE_LINE = "built-in-bath";
const MAKER = "built-in";

const fixture = (id: string, sku: string, name: string, style: Style, width: number, depth: number, height: number, sort: number, mount: number | null = null): Product => ({
  id: `fx-${id}`, line_id: FIXTURE_LINE, sku, name, description: null, category: "fixture", style, width, height, depth, mount_height: mount,
  doors: 0, drawers: 0, shelves: 0, split_height: null, door_open: null, placeable: true, image_url: null, source_url: null, sort, active: true,
});

const SHOWERS: [number, number][] = [[36, 36], [42, 36], [48, 36], [60, 32], [60, 36], [60, 42], [72, 36], [72, 42]];
const TUBS: [number, number][] = [[60, 30], [60, 32], [66, 32], [72, 36]];
export const VANITY_BASES = [24, 30, 36, 48, 60, 72];
export const vanityDoors = (width: number) => (width < 30 ? 1 : width <= 60 ? 2 : 4);
const MIRRORS = [24, 30, 36, 48, 60, 72];

export const FIXTURES: Product[] = [
  ...SHOWERS.map(([w, d], i) => fixture(`shower-${w}x${d}`, "SHOWER", `Shower, ${w} x ${d}`, "shower", w, d, 78, i)),
  ...TUBS.map(([w, d], i) => fixture(`tub-${w}x${d}`, "TUB", `Bathtub, ${w} x ${d}`, "bathtub", w, d, 20, 20 + i)),
  fixture("tub-free-60", "TUB", "Freestanding tub, 60 x 30", "bathtub", 60, 30, 23, 30),
  fixture("tub-free-66", "TUB", "Freestanding tub, 66 x 32", "bathtub", 66, 32, 23, 31),
  fixture("toilet", "TOILET", "Toilet, elongated", "toilet", 18, 29, 30, 40),
  fixture("toilet-round", "TOILET", "Toilet, round front", "toilet", 18, 27, 30, 41),
  fixture("pedestal", "SINK", "Pedestal sink", "pedestal_sink", 24, 20, 34, 50),
  ...VANITY_BASES.map((w, i): Product => ({ ...fixture(`vanity-${w}`, `VANITY${w}`, `Vanity without a sink, ${w} wide`, "base", w, 21, 34.5, 45 + i), category: "vanity", doors: vanityDoors(w), drawers: 0, shelves: 1 })),
  fixture("sink", "SINK", "Bathroom sink", "sink", 19, 17, 6, 52, 28),
  ...MIRRORS.map((w, i) => fixture(`mirror-${w}`, "MIRROR", `Mirror, ${w} wide`, "mirror", w, 1, 36, 60 + i, 42)),
];

/** One of each kind for the list; the other sizes are one click away once it is placed. */
export const FIXTURE_PICKS = ["fx-shower-60x36", "fx-tub-60x32", "fx-tub-free-60", "fx-toilet", "fx-vanity-36", "fx-sink", "fx-pedestal", "fx-mirror-30"];
export const PICK_NAME: Record<string, string> = { "fx-shower-60x36": "Stand-up shower", "fx-tub-60x32": "Bathtub", "fx-tub-free-60": "Freestanding tub", "fx-toilet": "Toilet", "fx-vanity-36": "Vanity, no sink", "fx-sink": "Sink", "fx-pedestal": "Pedestal sink", "fx-mirror-30": "Mirror" };

export function withFixtures(c: Catalog): Catalog {
  if (c.lines.some((l) => l.id === FIXTURE_LINE)) return c;
  return {
    ...c,
    manufacturers: [...c.manufacturers, { id: MAKER, name: "Generic", website: null, notes: null, sort: 999, active: true }],
    lines: [...c.lines, { id: FIXTURE_LINE, manufacturer_id: MAKER, name: "Bath fixtures", construction: "other", features: null, sort: 999, active: true }, { ...VANITY_PRODUCT_LINE, manufacturer_id: MAKER }],
    products: [...c.products, ...FIXTURES, ...READY_VANITIES],
  };
}

/** A new shower: glass door, curb, center drain, a niche on the back wall. */
export const defaultShower = (patch: Partial<ShowerSpec> = {}): ShowerSpec => ({
  entry: "door", doorWidth: 26, curb: true, drain: "center", seat: "none", plumbing: "left", handShower: false,
  headHeight: 80, valveHeight: 44, niche: { wall: "back", width: 24, height: 12, bottom: 48 }, tileTop: null, left: "glass", right: "glass",
  ...patch,
});

/** The shower over a tub: a curtain or doors on the tub, the head and valve at one end. */
export const defaultTubShower = (patch: Partial<ShowerSpec> = {}): ShowerSpec => defaultShower({ entry: "curtain", valveHeight: 32, curb: false, ...patch });

export const defaultTubFaucet = (it: { style: Style; name: string }): TubFaucet => (isFreestandingTub(it) ? { mount: "floor", side: "right" } : { mount: "deck", side: "left" });

/** A fixture as first placed: a shower with its glass and drain, an alcove tub with a shower over it, a freestanding tub with its floor faucet. */
export function withFixtureParts(it: PlacedItem): PlacedItem {
  if (it.style === "shower") return { ...it, shower: it.shower ?? defaultShower(), tubFaucet: null };
  if (it.style === "bathtub") return isFreestandingTub(it) ? { ...it, shower: null, tubFaucet: it.tubFaucet ?? defaultTubFaucet(it) } : { ...it, shower: it.shower ?? defaultTubShower(), tubFaucet: it.tubFaucet ?? defaultTubFaucet(it) };
  if (it.shower || it.tubFaucet) return { ...it, shower: null, tubFaucet: null };
  return it;
}

export const isFreestandingTub = (it: { style: Style; name: string }) => it.style === "bathtub" && /^freestanding/i.test(it.name);
