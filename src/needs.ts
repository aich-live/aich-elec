// The fields each criterion needs, as paths. A path that depends on an undeclared choice is not listed before it.
import type { Circuit, Declared, Rules, Supply } from "./types.js";
import { needsSoil } from "./validate.js";

export type Inputs = { s: Declared<Supply>; c: Declared<Circuit>; rules: Declared<Rules> };

export const absent = (fields: Record<string, unknown>): string[] =>
  Object.keys(fields).filter(path => fields[path] === undefined);

export function conductor({ c: { cable } }: Inputs): string[] {
  return absent({ "circuit.cable.material": cable?.material, "circuit.cable.insulation": cable?.insulation,
    "circuit.cable.mm2": cable?.mm2 });
}

export function loads({ s, c }: Inputs, needsPf: boolean): string[] {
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
export function voltage({ s, c }: Inputs): string[] {
  const phase = c.loads?.find(load => load.phase !== undefined)?.phase;
  if (phase === undefined) return [];
  return phase === "ABC" ? absent({ "supply.lineVoltage": s.lineVoltage }) : absent({ "supply.u0": s.u0 });
}

/** What a rating depends on, apart from the current. */
export function rated(input: Inputs): string[] {
  const { cable, device } = input.c;
  const { ratings } = input.rules;
  const soil = needsSoil(cable, ratings);
  return [...absent({ "circuit.device.inA": device?.inA }), ...conductor(input),
    ...absent({ "circuit.cable.method": cable?.method, "circuit.cable.grouping": cable?.grouping,
      "circuit.cable.ambientC": cable?.ambientC, "rules.ratings": ratings,
      ...(soil ? { "circuit.cable.soilResistivity": cable?.soilResistivity } : {}) })];
}

export function capacity(input: Inputs): string[] {
  const watts = input.c.loads?.some(load => load.watts !== undefined);
  return [...loads(input, false), ...(watts ? voltage(input) : []), ...rated(input)];
}

/** Whether the drop is calculated from R and X. */
export const reactive = ({ c }: Inputs): boolean => "xOhmKm" in (c.cable?.drop ?? {});

/** The cable of a drop: its length and either a coefficient or what R and X need. */
export function run(input: Inputs): string[] {
  const { cable } = input.c;
  const method: { mvPerAmpM?: number; xOhmKm?: number } = cable?.drop ?? {};
  const coefficient = "mvPerAmpM" in method ? { "circuit.cable.drop.mvPerAmpM": method.mvPerAmpM }
    : reactive(input) ? { "circuit.cable.drop.xOhmKm": method.xOhmKm } : { "circuit.cable.drop": undefined };
  return [...(reactive(input) ? conductor(input) : []), ...absent({ "circuit.cable.lengthM": cable?.lengthM,
    ...(reactive(input) ? { "circuit.cable.operatingC": cable?.operatingC } : {}), ...coefficient })];
}

export function drop(input: Inputs): string[] {
  return [...loads(input, reactive(input)), ...voltage(input), ...run(input),
    ...absent({ "rules.maxDropPercent": input.rules.maxDropPercent })];
}

export function fault(input: Inputs): string[] {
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

export function thermal(input: Inputs): string[] {
  const { cable, device } = input.c;
  return [...conductor(input), ...absent({ "circuit.cable.cpcMm2": cable?.cpcMm2,
    "circuit.device.letThroughA2s": device?.letThroughA2s })];
}

export function breaking({ s, c }: Inputs): string[] {
  return absent({ "supply.prospectiveA": s.prospectiveA, "circuit.device.breakingA": c.device?.breakingA });
}

/** False if a row fails, null if none fails and one has no verdict. */
export function verdict(rows: readonly object[]): boolean | null {
  const verdicts = rows.map(item => "pass" in item ? item.pass : null);
  return verdicts.includes(false) ? false : verdicts.includes(null) ? null : true;
}
