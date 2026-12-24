// Check every criterion of one complete circuit declaration.
// An absent, invalid or unrated input raises a RangeError.
import {
  breakingRow, capacityRow, designCurrent, dropRow, faultRow, groupingWarnings, lineResistance,
  protectiveResistance, thermalRow, voltages,
} from "./criteria.js";
import type { Circuit, Rules, Supply } from "./types.js";
import { positive, validate } from "./validate.js";

export function checkCircuit(s: Supply, c: Circuit, rules: Rules) {
  validate(s, c, rules, "complete");
  const { phase } = c.loads[0]!;
  const r1 = lineResistance(c.cable);
  const r2 = protectiveResistance(c.cable);
  const ib = designCurrent(s, c.loads, phase);
  const drop = dropRow(s, c, rules, phase);
  const va = positive(ib * voltages(s, phase).voltage, "va");
  const design = { clause: "IEC 60364-1 311", phase, factor: rules.demand[c.id]!, ib, va };
  const { source } = rules.ratings;
  const capacity = capacityRow(c, source, rules.ratings.factors(c.cable, phase === "ABC"), ib);
  const fault = faultRow(s, c, rules);
  const thermal = thermalRow(c);
  const breaking = breakingRow(s, c);
  return {
    circuit: c.id, device: c.device, cable: c.cable, rcd: c.rcd,
    ib, inA: c.device.inA, iz: capacity.iz, vdPercent: drop.vdPercent, zs: fault.zs,
    design, capacity, drop, fault, thermal, breaking, dropR: r1, r1, r2,
    warnings: groupingWarnings(c.cable, ib, capacity.iz),
    pass: capacity.pass && drop.pass && fault.pass && thermal.pass && breaking.pass,
  };
}
export type CircuitRow = ReturnType<typeof checkCircuit>;
