// Assess each criterion of a partly declared circuit on its own.
// A criterion with an absent input lists its paths, and one the rating provider has no value for gives its
// refusal. A present but invalid value raises a RangeError.
import {
  breakingRow, designCurrent, dropRow, faultRow, groupingWarnings, rate, thermalRow, type Refused,
} from "./criteria.js";
import type { CircuitRow } from "./check.js";
import type { Circuit, Criterion, Declared, Rules, Supply } from "./types.js";
import { breaking, capacity, drop, fault, loads, thermal, verdict, voltage, type Inputs } from "./needs.js";
import { validate, validateRated } from "./validate.js";

export type { Refused } from "./criteria.js";
export interface Missing {
  missing: readonly string[];
  /** Why the path is needed, where that follows from other fields. */
  reason?: string;
}
export type Assessment = { [K in Criterion]: CircuitRow[K] | Missing | (K extends "capacity" ? Refused : never) } & {
  /** Design current, null until the loads, their phase and their voltage are declared. */
  ib: number | null;
  warnings: string[];
  /** False when a criterion fails, null when none fails and one is missing or refused. */
  pass: boolean | null;
};

export function assessCircuit(
  s: Declared<Supply>, c: Declared<Circuit>, rules: Declared<Rules>,
): Assessment {
  validate(s, c, rules, "declared");
  const input: Inputs = { s, c, rules };
  validateRated(c.cable, rules.ratings);
  // A criterion reads only the fields its list names, so it runs once that list is empty.
  const [supply, circuit, full] = [s as Supply, c as Circuit, rules as Rules];
  const row = <T>(missing: string[], compute: () => T): T | Missing =>
    missing.length ? { missing } : compute();
  const phase = circuit.loads?.[0]?.phase;
  const watts = c.loads?.some(load => load.watts !== undefined);
  const known = !loads(input, false).length && !(watts && voltage(input).length);
  const ib = known ? designCurrent(supply, circuit.loads, phase!) : null;
  const rows = {
    capacity: row(capacity(input), () => rate(circuit, full, phase!, ib!)),
    drop: row(drop(input), () => dropRow(supply, circuit, full, phase!)),
    fault: row(fault(input), () => faultRow(supply, circuit, full)),
    thermal: row(thermal(input), () => thermalRow(circuit)),
    breaking: row(breaking(input), () => breakingRow(supply, circuit)),
  };
  const warnings = "iz" in rows.capacity ? groupingWarnings(circuit.cable, ib!, rows.capacity.iz) : [];
  return { ...rows, ib, warnings, pass: verdict(Object.values(rows)) };
}
