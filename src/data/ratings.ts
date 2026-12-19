// IEC 60364-5-52:2009 C.52.1, B.52.14 and B.52.17.
// Schneider Electrical Installation Guide G21, G12 and G16 (links in README).
import type { Ratings } from "../types.js";

// Method C columns for two PVC, three PVC, two XLPE, three XLPE.
type Rows = Readonly<Record<number, readonly [number, number, number, number]>>;
const cu: Rows = {
  1.5: [19.5, 17, 24, 22],
  2.5: [27, 23, 33, 30],
  4: [36, 31, 45, 40],
  6: [46, 40, 58, 51],
  10: [63, 54, 80, 70],
  16: [85, 73, 107, 94],
  25: [110, 95, 135, 119],
  35: [137, 117, 169, 147],
  50: [167, 141, 207, 179],
  70: [213, 179, 268, 229],
};
const al: Rows = {
  2.5: [21, 18.5, 26, 23],
  4: [28, 25, 35, 31],
  6: [36, 32, 45, 39],
  10: [49, 44, 62, 54],
  16: [66, 58, 84, 73],
  25: [83, 73, 101, 90],
};
const air: Record<number, readonly [number, number]> = {
  30: [1, 1],
  35: [0.94, 0.96],
  40: [0.87, 0.91],
};
const bunched = [1, 0.8, 0.7, 0.65, 0.6, 0.57, 0.54, 0.52, 0.5];

export const iec: Ratings = {
  source: "IEC 60364-5-52:2009 C.52.1, B.52.14, B.52.17",
  factors(c, balanced) {
    const xlpe = Number(c.insulation === "XLPE");
    const rows = c.material === "Cu" ? cu : al;
    const it = rows[c.mm2]?.[2 * xlpe + Number(balanced)];
    const ca = air[c.ambientC]?.[xlpe];
    const cg = bunched[c.grouping - 1];
    if (c.method !== "C" || !it || !ca || !cg) throw new RangeError("Unsupported IEC rating");
    return { it, ca, cg };
  },
};

// EIT 2001-56, Table 5-20. Thai Yazaki Technical Data A24 (link in README).
// Group 2 single cores in conduit, two or three loaded conductors.
const conduit: Record<number, readonly [number, number]> = {
  1.5: [15, 13],
  2.5: [21, 18],
  4: [28, 24],
  6: [36, 31],
  10: [50, 44],
};

export const eit: Ratings = {
  source: "EIT 2001-56 Table 5-20 (partial)",
  factors(c, balanced) {
    const it = conduit[c.mm2]?.[Number(balanced)];
    if (!it || c.method !== "group2-single" || c.material !== "Cu" || c.insulation !== "PVC"
      || c.grouping !== 1 || c.ambientC !== 40) throw new RangeError("Unverified EIT rating");
    return { it, ca: 1, cg: 1 };
  },
};
