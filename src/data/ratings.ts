// IEC 60364-5-52:2009 C.52.1, B.52.14 and B.52.17.
// Schneider Electrical Installation Guide G21, G12 and G16 (links in README).
import { buried, buriedMethods } from "./buried.js";
import type { RatedCable, Ratings } from "../types.js";

// G21 column numbers (including size in column 1), ordered PVC2, PVC3, XLPE2, XLPE3.
// G21 heads A1 PVC as "2 PVC | 3 PVC", but its values are three then two loaded conductors (as every other
// row and IEC B.52.2/B.52.4 order them), so A1 PVC reads columns 4 then 3. Dashes remain unavailable.
const columns: Record<string, readonly number[]> = {
  A1: [4, 3, 7, 6],
  A2: [3, 2, 6, 5],
  B1: [6, 5, 10, 8],
  B2: [5, 4, 8, 7],
  C: [8, 6, 11, 9],
  E: [9, 7, 12, 10],
};
type Rows = Readonly<Record<number, readonly (number | null)[]>>;
const cu: Rows = {
  1.5: [13, 13.5, 14.5, 15.5, 17, 18.5, 19.5, 22, 23, 24, 26],
  2.5: [17.5, 18, 19.5, 21, 23, 25, 27, 30, 31, 33, 36],
  4: [23, 24, 26, 28, 31, 34, 36, 40, 42, 45, 49],
  6: [29, 31, 34, 36, 40, 43, 46, 51, 54, 58, 63],
  10: [39, 42, 46, 50, 54, 60, 63, 70, 75, 80, 86],
  16: [52, 56, 61, 68, 73, 80, 85, 94, 100, 107, 115],
  25: [68, 73, 80, 89, 95, 101, 110, 119, 127, 135, 149],
  35: [null, null, null, 110, 117, 126, 137, 147, 158, 169, 185],
  50: [null, null, null, 134, 141, 153, 167, 179, 192, 207, 225],
  70: [null, null, null, 171, 179, 196, 213, 229, 246, 268, 289],
};
const al: Rows = {
  2.5: [13.5, 14, 15, 16.5, 18.5, 19.5, 21, 23, 24, 26, 28],
  4: [17.5, 18.5, 20, 22, 25, 26, 28, 31, 32, 35, 38],
  6: [23, 24, 26, 28, 32, 33, 36, 39, 42, 45, 49],
  10: [31, 32, 36, 39, 44, 46, 49, 54, 58, 62, 67],
  16: [41, 43, 48, 53, 58, 61, 66, 73, 77, 84, 91],
  25: [53, 57, 63, 70, 73, 78, 83, 90, 97, 101, 108],
};
const air: Record<number, readonly [number, number]> = {
  30: [1, 1],
  35: [0.94, 0.96],
  40: [0.87, 0.91],
};
// G16 row 1 includes enclosed and embedded circuits.
const bunched: Record<number, number> = {
  1: 1, 2: 0.8, 3: 0.7, 4: 0.65, 5: 0.6, 6: 0.57, 7: 0.54, 8: 0.52, 9: 0.5,
  12: 0.45, 16: 0.41, 20: 0.38,
};

function refusal(reason: string, c: RatedCable, balanced: boolean, detail = "") {
  const fields = [
    `method=${c.method}`, `material=${c.material}`, `mm2=${c.mm2}`, `insulation=${c.insulation}`,
    `ambientC=${c.ambientC}`, `grouping=${c.grouping}`, `loaded=${balanced ? 3 : 2}`,
  ];
  return new RangeError(`${reason}: ${fields.join(", ")}${detail}`);
}

export const iec: Ratings = {
  source: "IEC 60364-5-52:2009 C.52.1, B.52.4, B.52.14–17; "
    + "B.52.18 and B.52.19 tabulate buried grouping factors at 0.7 m depth and 2.5 K·m/W; "
    + "BS 7671 4D4A; ABB vol. 2 Table 12",
  soilMethods: buriedMethods,
  groupings: Object.keys(bunched).map(Number),
  factors(c, balanced) {
    const xlpe = Number(c.insulation === "XLPE");
    const rows = c.material === "Cu" ? cu : al;
    if (buriedMethods.includes(c.method)) {
      const result = buried(c, balanced);
      if (result) return result;
      throw refusal("Unsupported IEC rating", c, balanced, `, soilResistivity=${c.soilResistivity}`);
    }
    if (!Object.hasOwn(columns, c.method)) throw refusal("Unsupported IEC rating", c, balanced);
    const column = columns[c.method]![2 * xlpe + Number(balanced)]!;
    const it = rows[c.mm2]?.[column - 2];
    const ca = air[c.ambientC]?.[xlpe];
    const cg = bunched[c.grouping];
    if (!it || !ca || !cg) throw refusal("Unsupported IEC rating", c, balanced);
    return { it, ca, cg };
  },
};

// EIT 2001-56, Table 5-20. Thai Yazaki Technical Data A24 (link in README).
// Each group lists two then three loaded conductors, single then multi-core.
const offsets: Record<string, number> = {
  "group1-single": 0, "group1-multi": 1, "group2-single": 4, "group2-multi": 5,
};
const conduit: Record<number, readonly number[]> = {
  1: [10, 10, 9, 9, 12, 11, 10, 10],
  1.5: [13, 12, 12, 11, 15, 14, 13, 13],
  2.5: [17, 16, 16, 15, 21, 20, 18, 17],
  4: [23, 22, 21, 20, 28, 26, 24, 23],
  6: [30, 28, 27, 25, 36, 33, 31, 30],
  10: [40, 37, 37, 34, 50, 45, 44, 40],
  16: [53, 50, 49, 45, 66, 60, 59, 54],
  25: [70, 65, 64, 59, 88, 78, 77, 70],
  35: [86, 80, 77, 72, 109, 97, 96, 86],
  50: [104, 96, 94, 86, 131, 116, 117, 103],
  70: [131, 121, 118, 109, 167, 146, 149, 130],
};

export const eit: Ratings = {
  source: "EIT 2001-56 Table 5-20 (partial)",
  groupings: [1],
  factors(c, balanced) {
    if (!Object.hasOwn(offsets, c.method)) {
      throw refusal("Unverified EIT rating", c, balanced);
    }
    const it = conduit[c.mm2]?.[offsets[c.method]! + 2 * Number(balanced)];
    if (!it || c.material !== "Cu" || c.insulation !== "PVC"
      || c.grouping !== 1 || c.ambientC !== 40) throw refusal("Unverified EIT rating", c, balanced);
    return { it, ca: 1, cg: 1 };
  },
};
