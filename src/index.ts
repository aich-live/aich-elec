// Public entry point and board schedule.
// Demand is summed as apparent power and per-phase current magnitudes.
import { checkCircuit } from "./check.js";
import type { Circuit, Rules, Supply } from "./types.js";

export * from "./types.js";
export { checkCircuit };
export { iec, eit } from "./data/ratings.js";

export function checkBoard(s: Supply, circuits: readonly Circuit[], rules: Rules) {
  if (!circuits.length || new Set(circuits.map(c => c.id)).size !== circuits.length) {
    throw new RangeError("Expected circuits with unique IDs");
  }
  const rows = circuits.map(c => checkCircuit(s, c, rules));
  const phaseA = { L1: 0, L2: 0, L3: 0 };
  let totalVA = 0;
  for (const { design: { phase, va, ib } } of rows) {
    totalVA += va;
    if (phase === "ABC") {
      phaseA.L1 += ib;
      phaseA.L2 += ib;
      phaseA.L3 += ib;
    } else {
      phaseA[phase] += ib;
    }
  }
  const currents = Object.values(phaseA);
  if (![...currents, totalVA].every(Number.isFinite)) throw new RangeError("Board overflow");
  const spreadA = s.phases === 1 ? 0 : Math.max(...currents) - Math.min(...currents);
  return { clause: "IEC 60364-1 311", rows, phaseA, spreadA, totalVA, pass: rows.every(row => row.pass) };
}
