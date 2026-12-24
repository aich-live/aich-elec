// The inverter's circuit on the board. The circuit itself is checked by checkCircuit.
// Current flows toward the origin, so the drop of that circuit is a rise at the inverter.
import { checkCircuit } from "../index.js";
import type { CircuitRow, Rules, Supply } from "../index.js";
import { atMost, nonnegative, positive, verdict } from "./limits.js";
import type { Check, SourceBoard, SourceCircuit } from "./types.js";

const phases = ["L1", "L2", "L3"] as const;

function validate(s: Supply, c: SourceCircuit) {
  const { inverter, phase } = c;
  if ((inverter.phases === 3) !== (phase === "ABC") || ![1, 3].includes(inverter.phases)) {
    throw new RangeError("The phase must match the inverter's phases");
  }
  if (inverter.phases === 3 && s.phases === 1) throw new RangeError("Three-phase inverter on one phase");
  positive(inverter.acMaxA, "acMaxA");
}

// DTI URN 06/1972 2.3.1 recommends at most 1% between the inverter and the board.
function rise(row: CircuitRow, s: Supply): Check & { volts: number; terminalV: number } {
  const nominal = row.design.phase === "ABC" ? s.lineVoltage : s.u0;
  const { volts, vdPercent, limit } = row.drop;
  return { ...atMost("DTI URN 06/1972 2.3.1", vdPercent, limit), volts, terminalV: nominal + volts };
}

// The incomer check is derived here and not taken from a document: without load, the whole output leaves
// through that device.
// BS 7671:2018 551.7.2, quoted by IET Wiring Matters 103: InA is at least In plus the generators' output.
function backFeed(c: SourceCircuit, board: SourceBoard) {
  const sources = c.inverter.acMaxA + nonnegative(board.otherSourcesA, "otherSourcesA");
  const incomer = positive(board.incomerA, "incomerA");
  return {
    board: atMost("BS 7671:2018 551.7.2, quoted by IET", incomer + sources, positive(board.ratedA, "ratedA")),
    incomer: atMost("Derived here: export without load", sources, incomer),
  };
}

// IEC 60364-7-712, quoted by EIG: type B unless the sides are separated or the maker says otherwise.
function rcd(c: SourceCircuit) {
  const { separated, typeBNotRequired } = c.inverter;
  const type = c.rcd?.type ?? null;
  const excused = separated === true || typeBNotRequired === true;
  const known = separated === false && typeBNotRequired === false;
  const pass = type === null || type === "B" || excused ? true : known ? false : null;
  return { clause: "IEC 60364-7-712, quoted by EIG", type, typeBRequired: excused ? false : known ? true : null, pass };
}

// Largest difference between phases: load alone, source alone, and both. Generation counts as negative.
function imbalance(s: Supply, c: SourceCircuit, board: SourceBoard): Check {
  const clause = "EIG, Power quality, impact of solar self-consumption";
  const limit = board.maxImbalanceA === undefined ? null : nonnegative(board.maxImbalanceA, "maxImbalanceA");
  if (s.phases === 1 || c.phase === "ABC") return { clause, value: 0, limit, pass: true };
  const source = phases.map(p => (p === c.phase ? -c.inverter.acMaxA : 0));
  const spread = (amps: readonly number[]) => Math.max(...amps) - Math.min(...amps);
  if (!board.phaseA) {
    // Source alone is one of the three states. It can prove a failure, not a pass.
    const value = spread(source);
    return { clause, value, limit, pass: limit !== null && value > limit ? false : null };
  }
  const load = phases.map(p => nonnegative(board.phaseA![p], `phaseA.${p}`));
  const both = load.map((amps, i) => amps + source[i]!);
  return atMost(clause, Math.max(spread(load), spread(source), spread(both)), limit);
}

export function checkConnection(s: Supply, c: SourceCircuit, board: SourceBoard, rules: Rules) {
  validate(s, c);
  const { id, cable, device, rcd: residual, inverter, phase, maxRisePercent } = c;
  const loads = [{ phase, amps: inverter.acMaxA, pf: 1 }];
  const protectedBy = residual === undefined ? {} : { rcd: residual };
  // A source runs at full output for hours, so no demand factor applies.
  const circuit = checkCircuit(s, { id, cable, device, loads, ...protectedBy },
    { ...rules, demand: { [id]: 1 }, maxDropPercent: maxRisePercent });
  const checks = { rise: rise(circuit, s), ...backFeed(c, board), rcd: rcd(c), imbalance: imbalance(s, c, board) };
  const pass = verdict([circuit.pass, ...Object.values(checks).map(check => check.pass)]);
  return { circuit, ...checks, pass };
}
