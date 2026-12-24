// Predicates shared by the string range, the array check and the layout list.
// Each limit is written once, so the three functions agree at the boundary.
import type { CellRange, Check, Inverter, PvModule, Tracker } from "./types.js";

// Links are on the solar page of the site, site/solar.md.
export const clauses = {
  voltage: "SMA DC-PL-en-11 3.2.2.1",
  windowLow: "SMA DC-PL-en-11 3.2.2.2",
  windowHigh: "GoodWe SA-B-20230920-002 2.1",
  current: "GoodWe SA-B-20230508-001 2.1",
  shortCircuit: "AS/NZS 5033:2021 3.3.3 (a), quoted by SMA Australia",
  declaredFactor: "shortCircuitFactor, declared by the caller",
  mixed: "SMA SBxx-1AV-41 manual, requirements for the PV modules per input",
  reverse: "DTI URN 06/1972 2.1.10",
  fuse: "IEC 60364-7-712:2017 712.433.1.101.2, quoted by EIG",
  bifacialFuse: "CSI Solar IM/GN-BM-EN/1.8, minimum string fuse rating",
  capacity: "DTI URN 06/1972 2.1.2, 2.1.5 and 2.1.10",
  drop: "DTI URN 06/1972 2.1.4.1",
};

// Design current of a string is 1.25 × Isc (DTI URN 06/1972 2.1.2, SMA Australia on AS/NZS 5033:2021).
const currentMargin = 1.25;

export function positive(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(name);
  return value;
}

export function nonnegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(name);
  return value;
}

export function counted(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(name);
  return value;
}

export function atMost(clause: string, value: number | null, limit: number | null): Check {
  return { clause, value, limit, pass: value === null || limit === null ? null : value <= limit };
}

export function atLeast(clause: string, value: number, limit: number): Check {
  return { clause, value, limit, pass: value >= limit };
}

// One failure decides. Otherwise one missing input leaves the whole unassessed.
export function verdict(passes: readonly (boolean | null)[]): boolean | null {
  if (passes.includes(false)) return false;
  return passes.includes(null) ? null : true;
}

export function coefficient(value: number, name: string) {
  // Silicon and thin-film sheets print about -0.2 to -0.5 %/°C. A value outside this range is a unit error.
  if (!Number.isFinite(value) || value >= 0 || value < -0.01) {
    throw new RangeError(`${name}: expected a negative fraction per °C, such as -0.00265`);
  }
}

export function validateModule(m: PvModule) {
  positive(m.vocV, "vocV");
  positive(m.vmpV, "vmpV");
  positive(m.iscA, "iscA");
  positive(m.impA, "impA");
  if (m.vmpV >= m.vocV) throw new RangeError("vmpV must be below vocV");
  if (m.impA >= m.iscA) throw new RangeError("impA must be below iscA");
  coefficient(m.betaVocPerC, "betaVocPerC");
  if (m.betaVmpPerC !== undefined) coefficient(m.betaVmpPerC, "betaVmpPerC");
  positive(m.maxSystemV, "maxSystemV");
  positive(m.seriesFuseA, "seriesFuseA");
  if (!Number.isFinite(m.currentFactor) || m.currentFactor < 1) throw new RangeError("currentFactor");
}

export function validateCell(cell: CellRange) {
  const { minC, maxC } = cell;
  if (!(minC >= -90 && maxC <= 150 && minC <= maxC)) throw new RangeError("cell temperatures");
}

export function trackerAt(inverter: Inverter, index: number): Tracker {
  positive(inverter.dcMaxV, "dcMaxV");
  if (inverter.shortCircuitFactor !== undefined) {
    if (!(inverter.shortCircuitFactor >= 1)) throw new RangeError("shortCircuitFactor");
    positive(inverter.shortCircuitFactor, "shortCircuitFactor");
  }
  const tracker = Number.isSafeInteger(index) ? inverter.trackers[index] : undefined;
  if (!tracker) throw new RangeError(`tracker ${index} is not on the inverter`);
  positive(tracker.minV, "minV");
  positive(tracker.maxV, "maxV");
  if (tracker.minV >= tracker.maxV) throw new RangeError("minV must be below maxV");
  positive(tracker.maxInputA, "maxInputA");
  positive(tracker.maxShortCircuitA, "maxShortCircuitA");
  return tracker;
}

export interface ModuleVolts {
  vocColdV: number;
  vmpHotV: number | null;
  vmpColdV: number | null;
}

// V(T) = V(25 °C) × (1 + β × (T − 25)), Trina UM-M-0002 6.4.1.
export function moduleVolts(m: PvModule, cell: CellRange): ModuleVolts {
  const at = (volts: number, beta: number, t: number) =>
    positive(volts * (1 + beta * (t - 25)), "voltage at the cell temperature");
  const beta = m.betaVmpPerC;
  return {
    vocColdV: at(m.vocV, m.betaVocPerC, cell.minC),
    vmpHotV: beta === undefined ? null : at(m.vmpV, beta, cell.maxC),
    vmpColdV: beta === undefined ? null : at(m.vmpV, beta, cell.minC),
  };
}

// Vmpp falls as the cell warms. Without its coefficient the value at 25 °C can prove a failure, not a pass.
function windowChecks(m: PvModule, t: Tracker, cell: CellRange, v: ModuleVolts, count: number) {
  if (v.vmpHotV !== null && v.vmpColdV !== null) {
    return {
      windowLow: atLeast(clauses.windowLow, count * v.vmpHotV, t.minV),
      windowHigh: atMost(clauses.windowHigh, count * v.vmpColdV, t.maxV),
    };
  }
  const volts = count * m.vmpV;
  const low = cell.maxC >= 25 && volts < t.minV;
  const high = cell.minC <= 25 && volts > t.maxV;
  return {
    windowLow: { clause: clauses.windowLow, value: low ? volts : null, limit: t.minV, pass: low ? false : null },
    windowHigh: { clause: clauses.windowHigh, value: high ? volts : null, limit: t.maxV, pass: high ? false : null },
  };
}

export function seriesChecks(m: PvModule, inverter: Inverter, t: Tracker, cell: CellRange, count: number) {
  const v = moduleVolts(m, cell);
  return {
    voltage: atMost(clauses.voltage, count * v.vocColdV, inverter.dcMaxV),
    system: atMost(clauses.voltage, count * v.vocColdV, m.maxSystemV),
    ...windowChecks(m, t, cell, v, count),
  };
}

export const designCurrent = (m: PvModule) => currentMargin * m.currentFactor * m.iscA;

export function shortCircuit(m: PvModule, { shortCircuitFactor }: Inverter, t: Tracker, strings: number): Check {
  const factor = shortCircuitFactor ?? currentMargin;
  const clause = shortCircuitFactor === undefined ? clauses.shortCircuit : clauses.declaredFactor;
  return atMost(clause, strings * (factor * m.currentFactor * m.iscA), t.maxShortCircuitA);
}

export const inputCurrent = (m: PvModule, strings: number) => strings * (m.currentFactor * m.impA);

// The other strings on a tracker feed a faulted one.
export const reverseCurrent = (m: PvModule, strings: number) => (strings - 1) * designCurrent(m);

// The limits of a layout, in the order in which removedBy adds them.
export const limitNames = ["voltage", "system", "windowHigh", "windowLow", "reverse", "shortCircuit"] as const;
export type LimitName = typeof limitNames[number];

export function layoutLimits(m: PvModule, inverter: Inverter, t: Tracker, cell: CellRange, series: number) {
  const { voltage, system, windowHigh, windowLow } = seriesChecks(m, inverter, t, cell, series);
  const inSeries = {
    voltage: voltage.pass, system: system.pass, windowHigh: windowHigh.pass, windowLow: windowLow.pass,
  };
  return (strings: number): Record<LimitName, boolean | null> => ({
    ...inSeries, reverse: reverseCurrent(m, strings) <= m.seriesFuseA,
    shortCircuit: shortCircuit(m, inverter, t, strings).pass,
  });
}
