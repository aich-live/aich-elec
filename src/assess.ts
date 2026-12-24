// Assess each criterion of a partly declared circuit on its own.
// A criterion with an absent input lists its paths, and one the rating provider has no value for gives its
// refusal. A present but invalid value raises a RangeError.
import {
  breakingRow, designCurrent, dropRow, faultRow, groupingWarnings, rate, thermalRow, type Refused,
} from "./criteria.js";
import type { CircuitRow } from "./check.js";
import type { Circuit, Criterion, Declared, Rules, Supply } from "./types.js";
import { needsSoil, validate, validateRated } from "./validate.js";

export type { Refused } from "./criteria.js";
export interface Missing { missing: readonly string[] }
export type Assessment = { [K in Criterion]: CircuitRow[K] | Missing | (K extends "capacity" ? Refused : never) } & {
  /** Design current, null until the loads, their phase and their voltage are declared. */
  ib: number | null;
  warnings: string[];
  /** False when a criterion fails, null when none fails and one is missing or refused. */
  pass: boolean | null;
};
type Inputs = { s: Declared<Supply>; c: Declared<Circuit>; rules: Declared<Rules> };

const absent = (fields: Record<string, unknown>): string[] =>
  Object.keys(fields).filter(path => fields[path] === undefined);

function conductor({ c: { cable } }: Inputs): string[] {
  return absent({ "circuit.cable.material": cable?.material, "circuit.cable.insulation": cable?.insulation,
    "circuit.cable.mm2": cable?.mm2 });
}

function loads({ s, c }: Inputs, needsPf: boolean): string[] {
  if (!c.loads?.length) return ["circuit.loads"];
  // Only L1 exists on every supply. Any other phase counts once the supply is known to have it.
  const other = c.loads.some(({ phase }) => phase !== undefined && phase !== "L1");
  return [...(other ? absent({ "supply.phases": s.phases }) : []), ...c.loads.flatMap(({ phase, watts, amps, pf }, index) => {
    const at = `circuit.loads.${index}.`;
    return absent({ [at + "phase"]: phase, [at + "watts"]: watts ?? amps,
      ...(needsPf || amps === undefined ? { [at + "pf"]: pf } : {}) });
  })];
}

/** The voltage the loads' phase refers to. It cannot be named while no phase is declared. */
function voltage({ s, c }: Inputs): string[] {
  const phase = c.loads?.find(load => load.phase !== undefined)?.phase;
  if (phase === undefined) return [];
  return phase === "ABC" ? absent({ "supply.lineVoltage": s.lineVoltage }) : absent({ "supply.u0": s.u0 });
}

function capacity(input: Inputs): string[] {
  const { cable, device } = input.c;
  const { ratings } = input.rules;
  const soil = needsSoil(cable, ratings);
  const watts = input.c.loads?.some(load => load.watts !== undefined);
  return [...loads(input, false), ...(watts ? voltage(input) : []),
    ...absent({ "circuit.device.inA": device?.inA }), ...conductor(input),
    ...absent({ "circuit.cable.method": cable?.method, "circuit.cable.grouping": cable?.grouping,
      "circuit.cable.ambientC": cable?.ambientC, "rules.ratings": ratings,
      ...(soil ? { "circuit.cable.soilResistivity": cable?.soilResistivity } : {}) })];
}

function drop(input: Inputs): string[] {
  const { cable } = input.c;
  const method: { mvPerAmpM?: number; xOhmKm?: number } = cable?.drop ?? {};
  const reactive = "xOhmKm" in method;
  const coefficient = "mvPerAmpM" in method ? { "circuit.cable.drop.mvPerAmpM": method.mvPerAmpM }
    : reactive ? { "circuit.cable.drop.xOhmKm": method.xOhmKm } : { "circuit.cable.drop": undefined };
  return [...loads(input, reactive), ...voltage(input), ...(reactive ? conductor(input) : []),
    ...absent({ "circuit.cable.lengthM": cable?.lengthM,
      ...(reactive ? { "circuit.cable.operatingC": cable?.operatingC } : {}), ...coefficient,
      "rules.maxDropPercent": input.rules.maxDropPercent })];
}

function fault(input: Inputs): string[] {
  const { s, c, rules } = input;
  // The system decides between Ze and RA, so nothing else can be named before it.
  if (s.system === undefined) return ["supply.system"];
  if (s.system === "TT") {
    return absent({ "supply.ra": s.ra, ...(c.rcd ? { "circuit.rcd.deltaA": c.rcd.deltaA } : {}) });
  }
  return [...absent({ "supply.ze": s.ze, "supply.u0": s.u0, "rules.cmin": rules.cmin,
    "circuit.device.curve": c.device?.curve, "circuit.device.inA": c.device?.inA }),
  ...conductor(input), ...absent({ "circuit.cable.cpcMm2": c.cable?.cpcMm2,
    "circuit.cable.lengthM": c.cable?.lengthM, "circuit.cable.operatingC": c.cable?.operatingC })];
}

function thermal(input: Inputs): string[] {
  const { cable, device } = input.c;
  return [...conductor(input), ...absent({ "circuit.cable.cpcMm2": cable?.cpcMm2,
    "circuit.device.letThroughA2s": device?.letThroughA2s })];
}

function breaking({ s, c }: Inputs): string[] {
  return absent({ "supply.prospectiveA": s.prospectiveA, "circuit.device.breakingA": c.device?.breakingA });
}

export function assessCircuit(
  s: Declared<Supply>, c: Declared<Circuit>, rules: Declared<Rules>,
): Assessment {
  validate(s, c, rules, "declared");
  const input = { s, c, rules };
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
  const verdicts = Object.values(rows).map(item => "pass" in item ? item.pass : null);
  const warnings = "iz" in rows.capacity ? groupingWarnings(circuit.cable, ib!, rows.capacity.iz) : [];
  return { ...rows, ib, warnings,
    pass: verdicts.includes(false) ? false : verdicts.includes(null) ? null : true };
}
