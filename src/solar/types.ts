// Public declarations of aich-elec/solar. Values come from data sheets and from the design.
// Temperature coefficients are fractions per °C: a sheet's -0.265 %/°C is -0.00265.
import type { checkCircuit, Circuit, Phase } from "../index.js";

export interface PvModule {
  vocV: number;
  vmpV: number;
  iscA: number;
  impA: number;
  betaVocPerC: number;
  // Few data sheets give a coefficient for Vmpp. Without one the tracker window is not assessed.
  // vmpCoefficient derives a substitute for crystalline silicon from two values that sheets do print.
  betaVmpPerC?: number;
  maxSystemV: number;
  // Maximum series fuse rating or maximum reverse current, whichever the sheet prints.
  seriesFuseA: number;
  // Ratio of the largest Isc to the printed one: 1 for one active face, more for a bifacial module.
  currentFactor: number;
}

export interface Tracker {
  minV: number;
  maxV: number;
  maxInputA: number;
  maxShortCircuitA: number;
}

export interface Inverter {
  phases: 1 | 3;
  acMaxA: number;
  dcMaxV: number;
  trackers: readonly Tracker[];
  // At least simple separation between the AC and DC sides.
  separated?: boolean;
  // The maker's instructions state that a type B RCD is not required.
  typeBNotRequired?: boolean;
}

export interface CellRange {
  minC: number;
  maxC: number;
}

export interface StringPart {
  count: number;
  plane: string;
  shading: string;
}

export interface StringCable {
  // Largest DC resistance of one conductor at 20 °C, from the cable's data sheet.
  ohmKm20: number;
  // One-way route from the string to the inverter.
  lengthM: number;
  conductorC: number;
  // The maker's current rating after derating for the installed conditions.
  ratedA?: number;
}

export interface PvString {
  id: string;
  module: PvModule;
  parts: readonly StringPart[];
  // Index into the inverter's trackers.
  tracker: number;
  cable?: StringCable;
  fuseA?: number;
}

// A null value or limit names the missing side. The verdict is then null.
export interface Check {
  clause: string;
  value: number | null;
  limit: number | null;
  pass: boolean | null;
}

// The inverter limits its input current, so a larger one loses energy and does no damage. It never enters a verdict.
export interface InputWarning {
  tracker: number;
  clause: string;
  value: number;
  limit: number;
}

export type SourceCircuit = Omit<Circuit, "loads"> & {
  inverter: Inverter;
  phase: Phase;
  maxRisePercent: number;
};

export interface SourceBoard {
  // Rated current of the assembly in the arrangement used (InA).
  ratedA: number;
  // Rated current of the overcurrent device that protects the board (In).
  incomerA: number;
  // Rated output of the other sources on the same phase. Zero when there are none.
  otherSourcesA: number;
  // Demand on each phase without the source, such as phaseA from checkBoard.
  phaseA?: Readonly<Record<"L1" | "L2" | "L3", number>>;
  maxImbalanceA?: number;
}

export type CircuitRow = ReturnType<typeof checkCircuit>;
