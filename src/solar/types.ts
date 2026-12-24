// Public declarations of aich-elec/solar. Values come from data sheets and from the design.
// Temperature coefficients are fractions per °C: a sheet's -0.265 %/°C is -0.00265.
import type { Circuit, Phase } from "../index.js";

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
  // It scales Impp too.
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
  // Margin on Isc against maxShortCircuitA, at least 1. Left out, 1.25 applies (AS/NZS 5033:2021 3.3.3, quoted by SMA
  // Australia). Some makers accept a string whose Isc is just below the limit, which is a factor of 1.
  shortCircuitFactor?: number;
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

// The inverter limits its input current, so a larger one loses energy and does no damage.
export interface InputWarning {
  kind: "input current";
  tracker: number;
  clause: string;
  value: number;
  limit: number;
}

// Parallel strings on different planes or in different shading share one operating voltage and lose energy.
export interface MixedWarning {
  kind: "mixed strings";
  tracker: number;
  clause: string;
  planes: readonly string[];
  shadings: readonly string[];
}

// The value is the larger of the two currents. If withInverterA is within the limit and withoutInverterA is not,
// the inverter is not the cause. Both are null without phaseA, and where no source is on a single phase.
export interface Imbalance extends Check {
  withInverterA: number | null;
  withoutInverterA: number | null;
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
  // Rated output of the other sources in amperes per phase, on the inverter's phase. Zero when there are none.
  otherSourcesA: number;
  // Phase of those sources: "ABC" if they are balanced on a three-phase supply. Left out, the phase of a one-phase
  // inverter. Beside a three-phase inverter it is needed.
  otherSourcesPhase?: Phase;
  // Demand on each phase without the source, such as phaseA from checkBoard.
  phaseA?: Readonly<Record<"L1" | "L2" | "L3", number>>;
  maxImbalanceA?: number;
}
