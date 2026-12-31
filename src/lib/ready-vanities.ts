// The vanities on the website, ready to place: they come finished, with their
// own top and sinks, so they never take the design's cabinet color or
// countertop. Sizes are the published overall sizes, top included, to the
// nearest 1/8". `check` marks one whose depth and height are not published; it
// is drawn at the size of the next one in its collection and says so.
//
// Like the bath fixtures, they live here and not in the catalog tables.

import type { PlacedItem, Product, ProductLine } from "./types";

export const VANITY_LINE = "built-in-vanities";
export const VANITY_PRODUCT_LINE: Omit<ProductLine, "manufacturer_id"> = { id: VANITY_LINE, name: "Finished vanities", construction: "other", features: null, sort: 998, active: true };

/** legs; a recessed plinth; straight down to the floor; an open shelf below; or nothing (it hangs on the wall). */
type Base = "legs" | "plinth" | "flush" | "shelf" | "none";
export type FrontKind = "drawer" | "pair" | "door" | "apron";
export interface VanityFront { kind: FrontKind; x0: number; x1: number; /** From the bottom of the case, as fractions of it. */ y0: number; y1: number }

export interface ReadyVanity {
  finish: string;
  hex: string;
  /** Rows split by "/", columns by "|", each "width:fronts from the top": d drawer, p pair of doors, l one door, a the front of an apron sink. */
  front: string;
  base: Base;
  /** Sink centers, as fractions of the width. */
  sinks: number[];
  topHex: string;
  topName: string;
  check: boolean;
}

/** Top of a wall-hung vanity off the floor, the same as the standing ones. It can be changed on the piece. */
const HUNG_TOP = 34.5;
/** Thickness of the top, as drawn. */
export const VANITY_TOP = 1.25;
const CHECK = "Check the depth and height before you order. They are not published for this one.";

type Entry = { product: Product; spec: ReadyVanity };
let order = 0;
const v = (id: string, sku: string, name: string, finish: string, hex: string, [width, depth, height]: [number, number, number], front: string, base: Base, sinks: number[], topHex: string, topName: string, check = false): Entry => ({
  product: {
    id: `rv-${id}`, line_id: VANITY_LINE, sku, name, description: check ? CHECK : null, category: "fixture", style: "ready_vanity", width, height, depth,
    mount_height: base === "none" ? HUNG_TOP - height : null, doors: 0, drawers: 0, shelves: 0, split_height: null, door_open: null,
    placeable: true, image_url: `/vanities/${id}.webp`, source_url: null, sort: order++, active: true,
  },
  spec: { finish, hex, front, base, sinks, topHex, topName, check },
});

const ENTRIES: Entry[] = [
  v("marina-20-bathroom-vanity-driftwood-finish", "MARINA 20", "Marina 20\" vanity, Driftwood", "Driftwood", "#B78355", [20, 15.375, 34.5], "1:l", "shelf", [0.5], "#F4F4F1", "Ceramic"),
  v("annie-24-bathroom-vanity-weathered-fir", "ANNIE 24", "Annie 24\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [24, 18.75, 34.5], "1:d1,p3", "legs", [0.5], "#F4F4F1", "Ceramic"),
  v("ava-24-bathroom-vanity-reclaim-fir", "AVA 24", "Ava 24\" vanity, Reclaim Fir", "Reclaim Fir", "#A5794F", [24, 16.5, 34.5], "1:d,d,d", "legs", [0.5], "#F4F4F1", "Ceramic"),
  v("calamigo-24-bathroom-vanity-oak", "CALAMIGO 24", "Calamigo 24\" vanity, Oak", "Oak", "#C9A36B", [24, 22, 34.5], "1:d,d,d", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("vf200", "VF200", "Calamigo 24\" vanity, Walnut", "Walnut", "#4A3226", [24, 22, 34.5], "1:d,d,d", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("carlsbad-24-floating-bathroom-vanity-weathered-fir", "CARLSBAD 24", "Carlsbad 24\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [24, 18.5, 21.875], "1:d", "none", [0.5], "#F4F4F1", "Ceramic"),
  v("vf100", "VF100", "Chantal 24\" floating vanity, Washed Oak", "Washed Oak", "#C6A476", [24, 20.875, 21.625], "1:d,d", "none", [0.5], "#F4F4F1", "White engineered quartz"),
  v("la-jolla-24-floating-bathroom-vanity-washed-oak", "LA JOLLA 24", "La Jolla 24\" floating vanity, Washed Oak", "Washed Oak", "#C6A476", [24, 21, 22], "1:d", "none", [0.5], "#F4F4F1", "Engineered quartz"),
  v("redondo-24-bathroom-vanity-ash-oak", "REDONDO 24", "Redondo 24\" vanity, Ash Oak", "Ash Oak", "#CDB797", [24, 19.25, 34.5], "1:d2,d4,d3", "plinth", [0.5], "#F4F4F1", "Engineered quartz"),
  v("san-diego-24-freestanding-bathroom-vanity-oak", "SAN DIEGO 24", "San Diego 24\" vanity, Oak", "Oak", "#C9A36B", [24, 18.75, 34.5], "1:d", "shelf", [0.5], "#F4F4F1", "Ceramic"),
  v("san-diego-24-floating-bathroom-vanity-oak", "SAN DIEGO 24F", "San Diego 24\" floating vanity, Oak", "Oak", "#C9A36B", [24.375, 18.75, 19.5], "1:d", "none", [0.5], "#F4F4F1", "Ceramic"),
  v("san-diego-24-floating-bathroom-vanity-walnut", "SAN DIEGO 24F", "San Diego 24\" floating vanity, Walnut", "Walnut", "#4A3226", [24.375, 18.75, 19.5], "1:d", "none", [0.5], "#F4F4F1", "Ceramic"),
  v("san-diego-24-floating-bathroom-vanity-weathered-fir", "SAN DIEGO 24F", "San Diego 24\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [24.375, 18.75, 19.5], "1:d", "none", [0.5], "#F4F4F1", "Ceramic"),
  v("selena-24-bathroom-vanity-oak", "SELENA 24", "Selena 24\" vanity, Oak", "Oak", "#C9A36B", [24, 18.75, 35], "1:p", "shelf", [0.5], "#F4F4F1", "Ceramic"),
  v("annie-30-bathroom-vanity-weathered-fir", "ANNIE 30", "Annie 30\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [30, 22, 34.5], "1:d1,p3", "legs", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("aria-30-bathroom-vanity-in-sage", "ARIA 30", "Aria 30\" vanity, Sage", "Sage", "#7C8A78", [30, 22, 34.5], "1:d3,d4,d4", "flush", [0.5], "#F4F4F1", "White engineered quartz"),
  v("ava-30-bathroom-vanity-reclaim-fir", "AVA 30", "Ava 30\" vanity, Reclaim Fir", "Reclaim Fir", "#A5794F", [30, 16.5, 34.5], "1:d,d,d", "legs", [0.5], "#F4F4F1", "Ceramic"),
  v("calamigo-30-bathroom-vanity-oak", "CALAMIGO 30", "Calamigo 30\" vanity, Oak", "Oak", "#C9A36B", [30, 22, 34.5], "1:d,d,d", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("calamigo-30-bathroom-vanity-walnut", "CALAMIGO 30", "Calamigo 30\" vanity, Walnut", "Walnut", "#4A3226", [30, 22, 34.5], "1:d,d,d", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("carlsbad-30-floating-bathroom-vanity-weathered-fir", "CARLSBAD 30", "Carlsbad 30\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [30, 18.5, 22], "1:d,d", "none", [0.5], "#F4F4F1", "Ceramic"),
  v("carolina-30-bathroom-vanity-washed-oak", "CAROLINA 30", "Carolina 30\" vanity, Washed Oak", "Washed Oak", "#C6A476", [30, 19, 34.5], "1:d,d", "shelf", [0.5], "#F4F4F1", "White engineered quartz"),
  v("chantal-30-floating-bathroom-vanity-oak", "CHANTAL 30", "Chantal 30\" floating vanity, Oak", "Oak", "#C9A36B", [30, 21, 21.625], "1:d,d", "none", [0.5], "#F4F4F1", "White engineered quartz"),
  v("chantal-30-floating-bathroom-vanity-smoked-oak", "CHANTAL 30", "Chantal 30\" floating vanity, Smoked Oak", "Smoked Oak", "#7E6A5A", [30, 21, 21.625], "1:d,d", "none", [0.5], "#F4F4F1", "White engineered quartz"),
  v("jane-30-bathroom-vanity-smoked-oak", "JANE 30", "Jane 30\" vanity, Smoked Oak", "Smoked Oak", "#7E6A5A", [30, 19, 34.5], "1:d3,d4,d4", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("la-jolla-30-bathroom-vanity-smoked-oak", "LA JOLLA 30", "La Jolla 30\" vanity, Smoked Oak", "Smoked Oak", "#7E6A5A", [30, 22, 34.5], "1:d3,d4,d4", "plinth", [0.5], "#F4F4F1", "Engineered quartz"),
  v("la-jolla-30-bathroom-vanity-washed-oak", "LA JOLLA 30", "La Jolla 30\" vanity, Washed Oak", "Washed Oak", "#C6A476", [30, 22, 34.5], "1:d3,d4,d4", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("la-jolla-30-floating-bathroom-vanity-washed-oak", "LA JOLLA 30F", "La Jolla 30\" floating vanity, Washed Oak", "Washed Oak", "#C6A476", [30, 21, 22], "1:d,d", "none", [0.5], "#F4F4F1", "Engineered quartz", true),
  v("lucas-30-bathroom-vanity-washed-oak", "LUCAS 30", "Lucas 30\" vanity, Washed Oak", "Washed Oak", "#C6A476", [30, 22, 34.5], "1:p", "flush", [0.5], "#C9C6C0", "Concrete composite", true),
  v("marina-30-bathroom-vanity-weathered-fir-finish", "MARINA 30", "Marina 30\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [30, 20.5, 34.5], "1:a,d", "shelf", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("vm30", "VM30", "Monica 30\" vanity, Oak Gray", "Oak Gray", "#C5A57C", [30, 18.5, 34.5], "1:d,d", "shelf", [0.5], "#C9C6C0", "Concrete composite"),
  v("redondo-30-bathroom-vanity-ash-oak", "REDONDO 30", "Redondo 30\" vanity, Ash Oak", "Ash Oak", "#CDB797", [30, 22, 34.5], "1:d2,d4,d3", "plinth", [0.5], "#F4F4F1", "Engineered quartz"),
  v("san-diego-30-freestanding-bathroom-vanity-oak", "SAN DIEGO 30", "San Diego 30\" vanity, Oak", "Oak", "#C9A36B", [30, 18.75, 34.5], "1:d", "shelf", [0.5], "#F4F4F1", "Ceramic"),
  v("san-diego-30-floating-bathroom-vanity-oak", "SAN DIEGO 30F", "San Diego 30\" floating vanity, Oak", "Oak", "#C9A36B", [30, 18.75, 19.5], "1:d,d", "none", [0.5], "#F4F4F1", "Ceramic"),
  v("san-diego-30-floating-bathroom-vanity-walnut", "SAN DIEGO 30F", "San Diego 30\" floating vanity, Walnut", "Walnut", "#4A3226", [30, 18.75, 19.5], "1:d,d", "none", [0.5], "#C9C6C0", "Concrete composite"),
  v("san-diego-30-floating-bathroom-vanity-weathered-fir", "SAN DIEGO 30F", "San Diego 30\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [30, 18.75, 19.5], "1:d,d", "none", [0.5], "#C9C6C0", "Concrete composite"),
  v("savannah-30-bathroom-vanity-weathered-fir", "SAVANNAH 30", "Savannah 30\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [30, 22, 34.5], "1:p", "shelf", [0.5], "#F4F4F1", "White engineered quartz"),
  v("selena-30-bathroom-vanity-oak", "SELENA 30", "Selena 30\" vanity, Oak", "Oak", "#C9A36B", [30, 18.75, 35], "1:p", "shelf", [0.5], "#F4F4F1", "Ceramic"),
  v("annie-36-bathroom-vanity-weathered-fir", "ANNIE 36", "Annie 36\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [36, 22, 34.5], "2:d1,p3|1:d,d,d,d", "legs", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("aria-36-bathroom-vanity-in-sage", "ARIA 36", "Aria 36\" vanity, Sage", "Sage", "#7C8A78", [36, 22, 34.5], "1:d3,d4,d4", "flush", [0.5], "#F4F4F1", "White engineered quartz"),
  v("aria-36-bathroom-vanity-in-smoked-oak", "ARIA 36", "Aria 36\" vanity, Smoked Oak", "Smoked Oak", "#7E6A5A", [36, 22, 34.5], "1:d3,d4,d4", "flush", [0.5], "#F4F4F1", "White engineered quartz"),
  v("aria-36-bathroom-vanity-in-white", "ARIA 36", "Aria 36\" vanity, White", "White", "#F5F5F3", [36, 22, 34.5], "1:d3,d4,d4", "flush", [0.5], "#F4F4F1", "White engineered quartz"),
  v("calamigo-36-bathroom-vanity-oak", "CALAMIGO 36", "Calamigo 36\" vanity, Oak", "Oak", "#C9A36B", [36, 22, 34.5], "1:d,d,d", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("carlsbad-36-floating-bathroom-vanity-weathered-fir", "CARLSBAD 36", "Carlsbad 36\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [36, 18.5, 22], "1:d,d", "none", [0.5], "#C9C6C0", "Concrete composite"),
  v("carolina-36-bathroom-vanity-washed-oak", "CAROLINA 36", "Carolina 36\" vanity, Washed Oak", "Washed Oak", "#C6A476", [36, 19, 34.5], "1:d,d|1:d,d", "shelf", [0.5], "#F4F4F1", "White engineered quartz"),
  v("chantal-36-floating-bathroom-vanity-oak", "CHANTAL 36", "Chantal 36\" floating vanity, Oak", "Oak", "#C9A36B", [36, 20.875, 22], "1:d,d", "none", [0.5], "#F4F4F1", "White engineered quartz"),
  v("chantal-36-floating-bathroom-vanity-smoked-oak", "CHANTAL 36", "Chantal 36\" floating vanity, Smoked Oak", "Smoked Oak", "#7E6A5A", [36, 20.875, 22], "1:d,d", "none", [0.5], "#F4F4F1", "White engineered quartz"),
  v("jane-36-bathroom-vanity-smoked-oak", "JANE 36", "Jane 36\" vanity, Smoked Oak", "Smoked Oak", "#7E6A5A", [36, 19, 34.5], "1:d3,d4,d4", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("la-jolla-36-bathroom-vanity-washed-oak", "LA JOLLA 36", "La Jolla 36\" vanity, Washed Oak", "Washed Oak", "#C6A476", [36, 22, 34.5], "1:d3,d4,d4", "plinth", [0.5], "#F4F4F1", "Engineered quartz"),
  v("la-jolla-36-floating-bathroom-vanity-washed-oak", "LA JOLLA 36F", "La Jolla 36\" floating vanity, Washed Oak", "Washed Oak", "#C6A476", [36, 21, 22], "1:d,d", "none", [0.5], "#F4F4F1", "Engineered quartz"),
  v("lucas-36-bathroom-vanity-washed-oak", "LUCAS 36", "Lucas 36\" vanity, Washed Oak", "Washed Oak", "#C6A476", [36, 22, 34.5], "1:p", "flush", [0.5], "#C9C6C0", "Concrete composite"),
  v("monica-36-bathroom-vanity-oak-gray", "MONICA 36", "Monica 36\" vanity, Oak Gray", "Oak Gray", "#C5A57C", [36, 18.5, 34.5], "1:d,d", "shelf", [0.5], "#C9C6C0", "Concrete composite", true),
  v("redondo-36-bathroom-vanity-ash-oak", "REDONDO 36", "Redondo 36\" vanity, Ash Oak", "Ash Oak", "#CDB797", [36, 22, 34.5], "2:d1,p3|1:d2,d3,d3", "plinth", [0.32], "#F4F4F1", "White engineered quartz"),
  v("san-diego-36-freestanding-bathroom-vanity-oak", "SAN DIEGO 36", "San Diego 36\" vanity, Oak", "Oak", "#C9A36B", [36, 22, 34.5], "4:l|3:d,d,d", "shelf", [0.5], "#F4F4F1", "White engineered quartz"),
  v("san-diego-36-floating-bathroom-vanity-oak", "SAN DIEGO 36F", "San Diego 36\" floating vanity, Oak", "Oak", "#C9A36B", [36, 18.5, 22], "1:d,d", "none", [0.5], "#C9C6C0", "Concrete composite"),
  v("san-diego-36-floating-bathroom-vanity-walnut", "SAN DIEGO 36F", "San Diego 36\" floating vanity, Walnut", "Walnut", "#4A3226", [36, 18.5, 22], "1:d,d", "none", [0.5], "#C9C6C0", "Concrete composite"),
  v("san-diego-36-floating-bathroom-vanity-weathered-fir", "SAN DIEGO 36F", "San Diego 36\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [36, 18.5, 22], "1:d,d", "none", [0.5], "#C9C6C0", "Concrete composite"),
  v("annie-42-bathroom-vanity-weathered-fir", "ANNIE 42", "Annie 42\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [42, 22, 34.5], "3:d,d,d,d|5:d1,p3|3:d,d,d,d", "legs", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("betty-42-bathroom-vanity-weathered-gray", "BETTY 42", "Betty 42\" vanity, Weathered Gray", "Weathered Gray", "#3F4142", [42, 22, 34.5], "1:d|1:d|1:d/1:d|1:d", "shelf", [0.5], "#F4F4F1", "White"),
  v("calamigo-42-bathroom-vanity-oak", "CALAMIGO 42", "Calamigo 42\" vanity, Oak", "Oak", "#C9A36B", [42, 22, 34.5], "1:d,d,d", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("carlsbad-42-freestanding-bathroom-vanity-weathered-fir", "CARLSBAD 42", "Carlsbad 42\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [42, 22, 34.5], "1:d,d", "shelf", [0.5], "#C9C6C0", "Concrete composite"),
  v("carlsbad-42-floating-bathroom-vanity-weathered-fir", "CARLSBAD 42F", "Carlsbad 42\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [42, 20.5, 22], "1:d,d", "none", [0.5], "#C9C6C0", "Concrete composite"),
  v("chantal-42-floating-bathroom-vanity-oak", "CHANTAL 42", "Chantal 42\" floating vanity, Oak", "Oak", "#C9A36B", [42, 20.875, 21.625], "1:d,d", "none", [0.5], "#F4F4F1", "White engineered quartz"),
  v("la-jolla-42-bathroom-vanity-washed-oak", "LA JOLLA 42", "La Jolla 42\" vanity, Washed Oak", "Washed Oak", "#C6A476", [42, 22, 34.5], "1:d3,d4,d4|1:l|1:d3,d4,d4", "plinth", [0.5], "#F4F4F1", "Engineered quartz"),
  v("marina-42-bathroom-vanity-driftwood-finish", "MARINA 42", "Marina 42\" vanity, Driftwood", "Driftwood", "#B78355", [42, 22, 34.5], "1:d,d|1:l|1:d,d", "shelf", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("redondo-42-bathroom-vanity-ash-oak", "REDONDO 42", "Redondo 42\" vanity, Ash Oak", "Ash Oak", "#CDB797", [42, 22, 34.5], "4:d2,d3,d4|7:d1,p4|4:d2,d3,d4", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("san-diego-42-floating-bathroom-vanity-weathered-fir", "SAN DIEGO 42", "San Diego 42\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [42, 20.5, 22], "1:d,d", "none", [0.5], "#C9C6C0", "Concrete composite"),
  v("south-bay-42-bathroom-vanity-gray", "SOUTH BAY 42", "South Bay 42\" vanity, Gray", "Gray", "#8B8D92", [43, 22, 34], "3:d,d,d,d|5:d1,p3|3:d,d,d,d", "legs", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("venice-42-bathroom-vanity-oak-gray-finish", "VENICE 42", "Venice 42\" vanity, Oak Gray", "Oak Gray", "#C5A57C", [42, 22, 34.5], "2:p|1:d,d,d", "shelf", [0.5], "#F4F4F1", "White engineered quartz"),
  v("aria-48-bathroom-vanity-in-smoked-oak", "ARIA 48", "Aria 48\" vanity, Smoked Oak", "Smoked Oak", "#7E6A5A", [48, 22, 34.5], "1:d3,d4,d4|1:d3,d4,d4", "flush", [0.5], "#F4F4F1", "White engineered quartz"),
  v("calamigo-48-bathroom-vanity-oak", "CALAMIGO 48", "Calamigo 48\" vanity, Oak", "Oak", "#C9A36B", [48, 22, 34.5], "1:d3,d4,d5|2:p|1:d3,d4,d5", "plinth", [0.5], "#F4F4F1", "White engineered quartz"),
  v("kelly-48-bathroom-vanity-weathered-fir-white-engineered-stone-countertop", "KELLY 48", "Kelly 48\" vanity, Weathered Fir, white stone top", "Weathered Fir", "#B58E68", [48, 20.5, 34.5], "1:d,d,d,d|2:a1,p2|1:d,d,d,d", "plinth", [0.5], "#F4F4F1", "White engineered stone"),
  v("kelly-48-bathroom-vanity-weathered-fir", "KELLY 48", "Kelly 48\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [48, 20.5, 34.5], "1:d,d,d,d|2:a1,p2|1:d,d,d,d", "plinth", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("la-jolla-48-bathroom-vanity-washed-oak", "LA JOLLA 48", "La Jolla 48\" vanity, Washed Oak", "Washed Oak", "#C6A476", [48, 22, 34.5], "1:d3,d4,d4|1:d3,d4,d4", "plinth", [0.5], "#F4F4F1", "Engineered quartz"),
  v("marina-48-bathroom-vanity-weathered-fir-finish", "MARINA 48", "Marina 48\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [48, 20.5, 34.5], "1:d,d|2:a,d|1:d,d", "shelf", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("annie-55-bathroom-vanity-weathered-fir", "ANNIE 55", "Annie 55\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [55, 22, 34.5], "2:d1,p3|1:d,d,d,d|2:d1,p3", "legs", [0.24, 0.76], "#DADAD8", "Italian Carrara marble", true),
  v("aria-55-bathroom-vanity-in-smoked-oak", "ARIA 55", "Aria 55\" vanity, Smoked Oak", "Smoked Oak", "#7E6A5A", [55, 22, 34.5], "1:d3,d4,d4|1:d3,d4,d4", "flush", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("calamigo-55-bathroom-vanity-oak", "CALAMIGO 55", "Calamigo 55\" vanity, Oak", "Oak", "#C9A36B", [55, 22, 34.5], "3:p|2:d,d,d|3:p", "plinth", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("carolina-55-bathroom-vanity-washed-oak", "CAROLINA 55", "Carolina 55\" vanity, Washed Oak", "Washed Oak", "#C6A476", [55, 19, 34.5], "1:d,d|1:d,d|1:d,d", "shelf", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("la-jolla-55-bathroom-vanity-washed-oak", "LA JOLLA 55", "La Jolla 55\" vanity, Washed Oak", "Washed Oak", "#C6A476", [55, 22, 34.5], "1:d3,d4,d4|2:p|1:d3,d4,d4", "plinth", [0.5], "#F4F4F1", "Engineered quartz"),
  v("redondo-55-bathroom-vanity-ash-oak", "REDONDO 55", "Redondo 55\" vanity, Ash Oak", "Ash Oak", "#CDB797", [55, 22, 34.5], "4:d2,d3,d4|6:d1,p4|4:d2,d3,d4", "plinth", [0.5], "#F4F4F1", "Engineered quartz"),
  v("san-diego-55-freestanding-bathroom-vanity-oak", "SAN DIEGO 55", "San Diego 55\" vanity, Oak", "Oak", "#C9A36B", [55, 22, 34.5], "4:p|3:d,d,d|4:p", "shelf", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("san-diego-55-freestanding-bathroom-vanity-walnut", "SAN DIEGO 55", "San Diego 55\" vanity, Walnut", "Walnut", "#4A3226", [55, 22, 34.5], "4:p|3:d,d,d|4:p", "shelf", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("san-diego-55-freestanding-bathroom-vanity-weathered-fir", "SAN DIEGO 55", "San Diego 55\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [55, 22, 34.5], "4:p|3:d,d,d|4:p", "shelf", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("san-diego-55-floating-bathroom-vanity-oak", "SAN DIEGO 55F", "San Diego 55\" floating vanity, Oak", "Oak", "#C9A36B", [55, 21.625, 21.875], "1:d,d|1:d,d", "none", [0.24, 0.76], "#F4F4F1", "White engineered stone"),
  v("san-diego-55-floating-bathroom-vanity-weathered-fir", "SAN DIEGO 55F", "San Diego 55\" floating vanity, Weathered Fir", "Weathered Fir", "#B58E68", [55, 21.625, 21.875], "1:d,d|1:d,d", "none", [0.24, 0.76], "#F4F4F1", "White engineered stone"),
  v("south-bay-55-bathroom-vanity-gray", "SOUTH BAY 55", "South Bay 55\" vanity, Gray", "Gray", "#8B8D92", [55, 22, 34], "2:d1,p3|1:d,d,d,d|2:d1,p3", "legs", [0.24, 0.76], "#DADAD8", "Italian Carrara marble"),
  v("south-bay-55-bathroom-vanity-white", "SOUTH BAY 55", "South Bay 55\" vanity, White", "White", "#F5F5F3", [55, 22, 34], "2:d1,p3|1:d,d,d,d|2:d1,p3", "legs", [0.24, 0.76], "#DADAD8", "Italian Carrara marble"),
  v("venice-55-bathroom-vanity-oak-gray-finish", "VENICE 55", "Venice 55\" vanity, Oak Gray", "Oak Gray", "#C5A57C", [55, 22, 34.5], "4:p|3:d,d,d|4:p", "shelf", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("venice-55-floating-bathroom-vanity-oak-gray", "VENICE 55F", "Venice 55\" floating vanity, Oak Gray", "Oak Gray", "#C5A57C", [55, 20.5, 21.5], "4:p|3:d,d,d|4:p", "none", [0.24, 0.76], "#8E9092", "Engineered quartz"),
  v("annie-60-bathroom-vanity-weathered-fir", "ANNIE 60", "Annie 60\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [60, 22, 34.5], "3:d,d,d,d|4:d1,p3|3:d,d,d,d", "legs", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("calamigo-60-bathroom-vanity-oak", "CALAMIGO 60", "Calamigo 60\" vanity, Oak", "Oak", "#C9A36B", [60, 22, 34.5], "8:p|7:d,d,d|8:p", "plinth", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("chantal-60-floating-bathroom-vanity-oak", "CHANTAL 60", "Chantal 60\" floating vanity, Oak", "Oak", "#C9A36B", [60, 21, 21.75], "1:d,d|1:d,d", "none", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("kelly-60-bathroom-vanity-weathered-fir-white-engineered-stone-countertop", "KELLY 60", "Kelly 60\" vanity, Weathered Fir, white stone top", "Weathered Fir", "#B58E68", [60, 20.5, 34.5], "1:d,d,d,d|2:a1,p2|1:d,d,d,d", "plinth", [0.5], "#F4F4F1", "White engineered stone"),
  v("kelly-60-bathroom-vanity-weathered-fir", "KELLY 60", "Kelly 60\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [60, 20.5, 34.5], "1:d,d,d,d|2:a1,p2|1:d,d,d,d", "plinth", [0.5], "#DADAD8", "Italian Carrara marble"),
  v("redondo-60-bathroom-vanity-ash-oak", "REDONDO 60", "Redondo 60\" vanity, Ash Oak", "Ash Oak", "#CDB797", [60, 22, 34.5], "4:d1,p4|3:d2,d3,d4|4:d1,p4", "plinth", [0.24, 0.76], "#F4F4F1", "White engineered quartz", true),
  v("san-diego-60-freestanding-bathroom-vanity-oak", "SAN DIEGO 60", "San Diego 60\" vanity, Oak", "Oak", "#C9A36B", [60, 22, 34.5], "4:d,d,d|5:p|4:d,d,d", "shelf", [0.5], "#F4F4F1", "White engineered quartz"),
  v("venice-60-bathroom-vanity-oak-gray-finish", "VENICE 60", "Venice 60\" vanity, Oak Gray", "Oak Gray", "#C5A57C", [60, 22, 34.5], "4:p|3:d,d,d|4:p", "shelf", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("annie-72-bathroom-vanity-weathered-fir", "ANNIE 72", "Annie 72\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [72, 22, 34.5], "1:d1,p3|1:d,d,d,d|1:d1,p3", "legs", [0.24, 0.76], "#DADAD8", "Italian Carrara marble"),
  v("danny-72-bathroom-vanity-maple-grey", "DANNY 72", "Danny 72\" vanity, Maple Grey", "Maple Grey", "#4B4E57", [72, 22, 34.5], "5:d1,p3|3:d,d,d,d|5:d1,p3", "legs", [0.24, 0.76], "#DADAD8", "Italian Carrara marble"),
  v("kelly-72-bathroom-vanity-weathered-fir-white-engineered-countertop", "KELLY 72", "Kelly 72\" vanity, Weathered Fir, white stone top", "Weathered Fir", "#B58E68", [72, 20.5, 34.5], "2:a1,p2|1:d,d,d,d|2:a1,p2", "plinth", [0.2, 0.8], "#F4F4F1", "White engineered stone"),
  v("kelly-72-bathroom-vanity-weathered-fir", "KELLY 72", "Kelly 72\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [72, 20.5, 34.5], "2:a1,p2|1:d,d,d,d|2:a1,p2", "plinth", [0.2, 0.8], "#DADAD8", "Italian Carrara marble"),
  v("marina-72-bathroom-vanity-driftwood-finish", "MARINA 72", "Marina 72\" vanity, Driftwood", "Driftwood", "#B78355", [72, 22, 34.5], "1:a,d|1:a,d", "shelf", [0.25, 0.75], "#DADAD8", "Italian Carrara marble"),
  v("marina-72-bathroom-vanity-weathered-fir-finish", "MARINA 72", "Marina 72\" vanity, Weathered Fir", "Weathered Fir", "#B58E68", [72, 20.5, 34.5], "1:a,d|1:a,d", "shelf", [0.25, 0.75], "#F4F4F1", "White engineered stone"),
  v("san-diego-72-freestanding-bathroom-vanity-oak", "SAN DIEGO 72", "San Diego 72\" vanity, Oak", "Oak", "#C9A36B", [72, 22, 34.5], "4:p|3:d,d,d|4:p", "shelf", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("venice-72-bathroom-vanity-oak-gray-finish", "VENICE 72", "Venice 72\" vanity, Oak Gray", "Oak Gray", "#C5A57C", [72, 22, 34.5], "4:p|3:d,d,d|4:p", "shelf", [0.24, 0.76], "#F4F4F1", "White engineered quartz"),
  v("kelly-84-bathroom-vanity-weathered-fir-white-engineered-countertop", "KELLY 84", "Kelly 84\" vanity, Weathered Fir, white stone top", "Weathered Fir", "#B58E68", [84, 20.5, 34.5], "3:d,d,d,d|7:a1,p2|3:d,d,d,d|7:a1,p2|3:d,d,d,d", "plinth", [0.283, 0.717], "#F4F4F1", "White engineered stone"),
];

export const READY_VANITIES: Product[] = ENTRIES.map((e) => e.product);
const SPECS = new Map(ENTRIES.map((e) => [e.product.id, e.spec]));
const PLAIN: ReadyVanity = { finish: "", hex: "#C9A36B", front: "1:p", base: "plinth", sinks: [0.5], topHex: "#F4F4F1", topName: "", check: false };

export const vanitySpec = (productId: string | undefined): ReadyVanity => SPECS.get(productId ?? "") ?? PLAIN;

/** The sizes there are, for the size buttons in the list. */
export const VANITY_SIZES = [...new Set(READY_VANITIES.map(vanitySize))];

/** The size it is sold as; the exact width can be a little more. */
export function vanitySize(p: Pick<Product, "name" | "width">): number {
  return Number(/ (\d+)"/.exec(p.name)?.[1] ?? p.width ?? 0);
}

/** Its top and sinks, for the schedule. */
export function vanityNote(it: Pick<PlacedItem, "productId">): string {
  const s = vanitySpec(it.productId);
  const top = s.topName ? `${s.topName} top` : "Top";
  return `${top} and ${s.sinks.length > 1 ? `${s.sinks.length} sinks` : "sink"} included${s.check ? "; confirm depth and height" : ""}`;
}

/** The doors and drawers, as fractions of the case. */
export function vanityFronts(front: string): VanityFront[] {
  const KIND: Record<string, FrontKind> = { d: "drawer", p: "pair", l: "door", a: "apron" };
  const out: VanityFront[] = [];
  const rows = front.split("/");
  rows.forEach((row, r) => {
    const top = 1 - r / rows.length;
    const high = 1 / rows.length;
    const cols = row.split("|").map((c) => { const [w, f] = c.split(":"); return { w: Number(w), f: f.split(",").map((x) => ({ kind: KIND[x[0]], h: Number(x.slice(1) || 1) })) }; });
    const wide = cols.reduce((n, c) => n + c.w, 0);
    let x = 0;
    for (const c of cols) {
      const tall = c.f.reduce((n, f) => n + f.h, 0);
      let y = top;
      for (const f of c.f) {
        const h = (f.h / tall) * high;
        out.push({ kind: f.kind, x0: x / wide, x1: (x + c.w) / wide, y0: y - h, y1: y });
        y -= h;
      }
      x += c.w;
    }
  });
  return out;
}
