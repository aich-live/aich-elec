// Buried multicore PVC circuits. See README for source links and installation limits.
// D and D1 use separate touching ducts, D2 uses touching directly buried cables.
import type { RatedCable } from "../types.js";

export const buriedMethods: readonly string[] = ["D", "D1", "D2"];

type Pair = readonly [number, number | null];

// IEC 60364-5-52:2009 clause 523, Table B.52.4 (Schneider G20).
// Three loaded conductors, D1 then D2. Blank aluminium entries remain unverified.
const copper: Record<number, Pair> = {
  1.5: [18, 19], 2.5: [24, 24], 4: [30, 33], 6: [38, 41], 10: [50, 54],
  16: [64, 70], 25: [82, 92], 35: [98, 110], 50: [116, 130], 70: [143, 162],
};
// IEC 60364-5-52:2009 clause 523, Table B.52.4 (Schneider G20), aluminium.
const aluminium: Record<number, Pair> = {
  2.5: [18.5, null], 4: [24, null], 6: [30, null], 10: [39, null], 16: [50, 53], 25: [64, 69],
};

// BS 7671:2018+A1:2020 Appendix 4, Table 4D4A column 6 (IET Wiring Matters 87, Fig. 6).
// Installation 70, two-core armoured copper in a duct. No IEC D2 inference.
const twin: Record<number, number> = {
  1.5: 22, 2.5: 29, 4: 37, 6: 46, 10: 60, 16: 78, 25: 99, 35: 119, 50: 140, 70: 173,
};

// IEC 60364-5-52:2009 clause 523, Table B.52.15 (Schneider G13), PVC ground °C.
const ground: Record<number, number> = {
  10: 1.10, 15: 1.05, 20: 1, 25: 0.95, 30: 0.89, 35: 0.84,
  40: 0.77, 45: 0.71, 50: 0.63, 55: 0.55, 60: 0.45,
};

// IEC 60364-5-52:2009 clause 523, Table B.52.16 (Schneider G14), K·m/W, D1 then D2.
const soil: Record<number, readonly [number, number]> = {
  0.5: [1.28, 1.88], 0.7: [1.20, 1.62], 1: [1.18, 1.5], 1.5: [1.1, 1.28],
  2: [1.05, 1.12], 2.5: [1, 1], 3: [0.96, 0.90],
};

// ABB Electrical Installation Handbook vol. 2, 1SDC010001D0201 §2.2 Table 12, nil clearance.
const ducts: Record<number, number> = { 1: 1, 2: 0.85, 3: 0.75, 4: 0.70, 5: 0.65, 6: 0.60 };
// IEC 60364-5-52:2009 clause 523, Table B.52.18 (Schneider G18), nil clearance.
const direct: Record<number, number> = {
  1: 1, 2: 0.75, 3: 0.65, 4: 0.60, 5: 0.55, 6: 0.50, 7: 0.45, 8: 0.43, 9: 0.41,
  12: 0.36, 16: 0.32, 20: 0.29,
};

export function buried(c: RatedCable, balanced: boolean) {
  const rho = c.soilResistivity;
  if (c.insulation !== "PVC" || rho === undefined || !Number.isFinite(rho)) return;
  const column = c.method === "D2" ? 1 : 0;
  const rows = c.material === "Cu" ? copper : aluminium;
  const it = balanced ? rows[c.mm2]?.[column]
    : c.material === "Cu" && column === 0 ? twin[c.mm2] : undefined;
  const ca = ground[c.ambientC];
  const cs = soil[rho]?.[column];
  const cg = (column ? direct : ducts)[c.grouping];
  if (it && ca && cg && cs) return { it, ca, cg, cs };
}
