// Public entry point and board schedule.
// Demand is summed as apparent power and per-phase current magnitudes.
import { checkCircuit } from "./check.js";
import type { Circuit, Rules, Supply } from "./types.js";

export * from "./types.js";
export { checkCircuit };
export type { CircuitRow } from "./check.js";
export * from "./assess.js";
export * from "./choose.js";
export * from "./limits.js";
export * from "./feeder/index.js";
export { iec, eit } from "./data/ratings.js";

type Assessment = "pass" | "fail" | "not assessed";

function assess(actual: number, limit: number | undefined, field: string): Assessment {
  if (limit === undefined) return "not assessed";
  if (!Number.isFinite(limit) || limit < 0 || (field === "incomerA" && limit === 0)) {
    throw new RangeError(field);
  }
  return actual <= limit ? "pass" : "fail";
}

export function checkBoard(s: Supply, circuits: readonly Circuit[], rules: Rules) {
  if (!circuits.length || new Set(circuits.map(c => c.id)).size !== circuits.length) {
    throw new RangeError("Expected circuits with unique IDs");
  }
  const rows = circuits.map(c => checkCircuit(s, c, rules));
  const phaseA = { L1: 0, L2: 0, L3: 0 };
  let totalVA = 0;
  for (const { design: { phase, va, ib, factor } } of rows) {
    totalVA += va * factor;
    if (phase === "ABC") {
      phaseA.L1 += ib * factor;
      phaseA.L2 += ib * factor;
      phaseA.L3 += ib * factor;
    } else {
      phaseA[phase] += ib * factor;
    }
  }
  const currents = Object.values(phaseA);
  if (![...currents, totalVA].every(Number.isFinite)) throw new RangeError("Board overflow");
  const spreadA = s.phases === 1 ? 0 : Math.max(...currents) - Math.min(...currents);
  const incomer = assess(Math.max(...currents), rules.incomerA, "incomerA");
  const imbalance = assess(spreadA, rules.maxSpreadA, "maxSpreadA");
  const failed = rows.some(row => !row.pass) || incomer === "fail" || imbalance === "fail";
  const complete = incomer === "pass" && imbalance === "pass";
  const pass = failed ? false : complete ? true : null;
  return { clause: "IEC 60364-1 311", rows, phaseA, spreadA, totalVA, incomer, imbalance, pass };
}
