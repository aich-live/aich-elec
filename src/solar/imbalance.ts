// Difference between the phases of a three-phase supply with one-phase sources.
// Derived here: the load, the inverter and the other sources are each on or off, and the largest difference counts.
// The difference is convex in each of them, so no partial output exceeds it. SMA's leaflet on VDE-AR-N 4105 adds
// up the one-phase inverters of a phase. It does not combine them with the load.
import type { Phase, Supply } from "../index.js";
import { atMost, nonnegative } from "./limits.js";
import type { Imbalance, SourceBoard, SourceCircuit } from "./types.js";

const phases = ["L1", "L2", "L3"] as const;
const idle = [0, 0, 0];

// Amperes on each phase. An equal amount on all three makes no difference between them.
const on = (phase: Phase, amps: number) => phases.map(p => (p === phase ? amps : 0));

function largest(loads: readonly number[][], inverter: readonly number[], others: readonly number[]) {
  const spreads = loads.flatMap(load => [idle, others].map(other => {
    const net = load.map((amps, i) => amps - inverter[i]! - other[i]!);
    return Math.max(...net) - Math.min(...net);
  }));
  return Math.max(...spreads);
}

function otherPhase(s: Supply, c: SourceCircuit, board: SourceBoard): Phase | null {
  const declared = board.otherSourcesPhase;
  if (declared === undefined) return c.phase === "ABC" ? null : c.phase;
  const balanced = declared === "ABC" && s.phases === 3;
  if (balanced || declared === c.phase || (c.phase === "ABC" && phases.some(p => p === declared))) return declared;
  throw new RangeError("otherSourcesPhase: expected the inverter's phase, ABC, or any phase beside a three-phase inverter");
}

export function imbalance(s: Supply, c: SourceCircuit, board: SourceBoard): Imbalance {
  const clause = "Derived here: load, inverter and other sources, each on or off";
  const limit = board.maxImbalanceA === undefined ? null : nonnegative(board.maxImbalanceA, "maxImbalanceA");
  const row = { clause, limit, withInverterA: null, withoutInverterA: null };
  const others = nonnegative(board.otherSourcesA, "otherSourcesA");
  const at = otherPhase(s, c, board);
  if (s.phases === 1) return { ...row, value: 0, pass: true };
  if (others > 0 && at === null) return { ...row, value: null, pass: null };
  const inverterA = on(c.phase, c.inverter.acMaxA);
  const othersA = at === null ? idle : on(at, others);
  if (![...inverterA, ...othersA].some(amps => amps > 0)) return { ...row, value: 0, pass: true };
  if (!board.phaseA) {
    // Sources without load are some of the states. They can prove a failure, not a pass.
    const value = largest([idle], inverterA, othersA);
    return { ...row, value, pass: limit !== null && value > limit ? false : null };
  }
  const load = phases.map(p => nonnegative(board.phaseA![p], `phaseA.${p}`));
  const withInverterA = largest([idle, load], inverterA, othersA);
  const withoutInverterA = largest([idle, load], idle, othersA);
  return { ...atMost(clause, Math.max(withInverterA, withoutInverterA), limit), withInverterA, withoutInverterA };
}
