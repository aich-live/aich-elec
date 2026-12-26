// Declarations of feeders: what a cable between two boards carries, where it starts and what it hands on.
import type { Missing } from "../assess.js";
import type { CircuitRow } from "../check.js";
import type { Refused } from "../criteria.js";
import type { Cable, Circuit, Declared, Phase, Rules, Supply } from "../types.js";

export type Line = Exclude<Phase, "ABC">;
type Alone = { [K in Line]: Readonly<Record<K, number>> }[Line];
/** One value for each line of a cable: all three, or the only line of a one-phase cable. Undefined is the same as absent. */
export type Lines = Readonly<Record<Line, number>> | Alone;

export interface Feeder {
  id: string;
  /** Lines of the cable. A one-phase cable at a three-phase board states 1. Three stated currents need no `phases`. */
  phases?: Supply["phases"];
  /** Current of each line at nominal voltage. A line of a three-phase cable without a load carries 0. */
  amps: Lines;
  /** Lagging power factor of each line, against the nominal voltage of that line. One number stands for every line. */
  pf: number | Lines;
  cable: Cable;
  device: Circuit["device"] & {
    /** The current that trips the breaker within 5 s: the upper edge of its maker's curve. */
    trip5sA?: number;
  };
  rcd?: Circuit["rcd"];
}

/** What each line has lost, in percent of u0. */
export type LineLosses = Readonly<Partial<Record<Line, number>>>;
/** The board a cable starts at. Nothing is lost at the origin of the installation, and that is stated as 0. */
export interface Origin {
  supply: Declared<Supply>;
  lostPercent?: 0 | LineLosses;
}
/** The board behind a cable, which is the origin of the next one. */
export interface FarBoard extends Origin { lostPercent?: LineLosses }

export type FeederRules = Pick<Rules, "ratings" | "cmin" | "maxDropPercent">;

/** Volts between line and neutral, their percentage of u0, and the sum of the percentages from the origin. */
export interface LineDrop { volts: number; vdPercent: number; lostPercent: number }

export interface FeederDrop {
  clause: string;
  lines: Partial<Record<Line, LineDrop>>;
  /** The line that has lost most, and its loss. The limit applies to it. */
  worst: Line;
  lostPercent: number;
  limit: number;
  pass: boolean;
}

/**
 * On TN the loop is judged by the current that trips within `seconds`. If these are 5, both conductors must also have
 * `minimumMm2` to withstand that current so long, and `reason` tells if only that fails. On TT the row is that of a circuit.
 */
export type FeederFault = Extract<CircuitRow["fault"], { zs: null }>
  | { clause: string; seconds: number; ia: number; zs: number; limit: number; minimumMm2?: number; reason?: string;
    pass: boolean };

/** Something the verdict does not cover. `code` is stable and `text` is for display. */
export interface OpenPoint {
  code: "selectivity" | "simultaneous-currents" | "equal-neutral" | "harmonics" | "flexible-conductor" | "zero-reactance";
  text: string;
}

export interface FeederAssessment {
  capacity: CircuitRow["capacity"] | Missing | Refused;
  drop: FeederDrop | Missing;
  fault: FeederFault | Missing;
  thermal: CircuitRow["thermal"] | Missing;
  breaking: CircuitRow["breaking"] | Missing;
  /** Current the cable is judged by: the largest of the lines and the neutral. Null until every line is declared. */
  ib: number | null;
  neutralA: number | null;
  warnings: string[];
  /** False when a criterion fails, null when none fails and one is missing or refused. */
  pass: boolean | null;
  open: readonly OpenPoint[];
  /** The board behind the cable. What could not be calculated is absent, so the next assessment names it. */
  to: FarBoard;
}
