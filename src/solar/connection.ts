// The inverter's circuit on the board. The circuit itself is checked by checkCircuit.
// Current flows toward the origin, so the drop of that circuit is a rise at the inverter.
import { checkCircuit } from "../index.js";
import type { CircuitRow, Rules, Supply } from "../index.js";
import { imbalance } from "./imbalance.js";
import { atMost, nonnegative, positive, verdict } from "./limits.js";
import type { Check, SourceBoard, SourceCircuit } from "./types.js";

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

// Type B, or B+ which also covers the currents of type B (DIN VDE 0664-400), suits every inverter. Where type B is
// not needed, SMA RCD-TI-en-45 4.1 names type A, and type F extends type A. No source read names type AC, so it has
// no verdict there. Any other name has none either.
function typePass(type: string, typeBRequired: boolean | null): boolean | null {
  if (type === "B" || type === "B+") return true;
  if (type === "A" || type === "F") return typeBRequired === null ? null : !typeBRequired;
  return type === "AC" && typeBRequired ? false : null;
}

// IEC 60364-7-712, quoted by EIG: type B unless the sides are separated or the maker says otherwise.
function rcd(s: Supply, c: SourceCircuit, circuit: CircuitRow) {
  const { separated, typeBNotRequired } = c.inverter;
  const excused = separated === true || typeBNotRequired === true;
  const typeBRequired = excused ? false : separated === false && typeBNotRequired === false ? true : null;
  if (!c.rcd) {
    // SMA RCD-TI-en-45 2.1 and 2.3: needed on TT, and on TN where the breaker does not disconnect in time.
    const needed = s.system === "TT" || !circuit.fault.pass;
    return { clause: "IEC 60364-4-41, quoted by SMA RCD-TI-en-45 2.1", type: null, typeBRequired, pass: !needed };
  }
  const type = c.rcd.type.trim().toUpperCase();
  return { clause: "IEC 60364-7-712, quoted by EIG", type, typeBRequired, pass: typePass(type, typeBRequired) };
}

export function checkConnection(s: Supply, c: SourceCircuit, board: SourceBoard, rules: Rules) {
  validate(s, c);
  const { id, cable, device, rcd: residual, inverter, phase, maxRisePercent } = c;
  const loads = [{ phase, amps: inverter.acMaxA, pf: 1 }];
  const protectedBy = residual === undefined ? {} : { rcd: residual };
  // A source runs at full output for hours, so no demand factor applies.
  const circuit = checkCircuit(s, { id, cable, device, loads, ...protectedBy },
    { ...rules, demand: { [id]: 1 }, maxDropPercent: maxRisePercent });
  const checks = { rise: rise(circuit, s), ...backFeed(c, board), rcd: rcd(s, c, circuit), imbalance: imbalance(s, c, board) };
  const pass = verdict([circuit.pass, ...Object.values(checks).map(check => check.pass)]);
  return { circuit, ...checks, pass };
}
