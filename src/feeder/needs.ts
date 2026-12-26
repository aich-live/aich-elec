// The fields each criterion of a feeder needs, as paths from the arguments of assessFeeder.
import { absent, conductor, fault, rated, reactive, run, type Inputs } from "../needs.js";
import type { Declared } from "../types.js";
import { linesOf, valueAt } from "./lines.js";
import type { Feeder, FeederRules, Origin } from "./types.js";

/** The arguments, and the part that a feeder shares with a circuit. */
export interface Given { from: Origin; f: Declared<Feeder>; shared: Inputs }

export function given(from: Origin, f: Declared<Feeder>, rules: Declared<FeederRules>): Given {
  const { id, cable, device, rcd } = f;
  return { from, f, shared: { s: from.supply, c: { id, cable, device, rcd }, rules } };
}

/** Name the fields shared with a circuit as this function's arguments do. */
export const own = (paths: readonly string[]): string[] =>
  paths.map(path => path.replace(/^circuit\./, "feeder.").replace(/^supply\./, "from.supply."));

/** The currents. Three lines need their power factors for the neutral. */
export function currents({ from, f }: Given, needsPf: boolean): string[] {
  const lines = linesOf(f.amps);
  if (!lines.length) return ["feeder.amps"];
  const factors = !needsPf && lines.length === 1 ? []
    : f.pf === undefined ? ["feeder.pf"] : lines.filter(line => valueAt(f.pf, line) === undefined).map(line => `feeder.pf.${line}`);
  return [...(lines.some(line => line !== "L1") ? absent({ "from.supply.phases": from.supply.phases }) : []),
    ...lines.filter(line => valueAt(f.amps, line) === undefined).map(line => `feeder.amps.${line}`), ...factors];
}

export const capacity = (all: Given): string[] => [...currents(all, false), ...own(rated(all.shared))];

/** The drop of this cable and what its lines had lost before it. */
export function loss(all: Given): string[] {
  const { from: { supply, lostPercent }, f, shared } = all;
  const before = lostPercent === undefined ? ["from.lostPercent"] : linesOf(f.amps)
    .filter(line => valueAt(lostPercent, line) === undefined).map(line => `from.lostPercent.${line}`);
  return [...currents(all, reactive(shared)), ...absent({ "from.supply.u0": supply.u0 }), ...before, ...own(run(shared))];
}

const reactance = ({ f: { cable } }: Given): string[] => {
  const { xOhmKm }: { mvPerAmpM?: number; xOhmKm?: number } = cable?.drop ?? {};
  return absent({ "feeder.cable.drop.xOhmKm": xOhmKm });
};

/** The source impedance of the next board: no breaker is needed for it. */
export function onward(all: Given): string[] {
  const { from: { supply }, f: { cable }, shared } = all;
  return [...absent({ "from.supply.ze": supply.ze }), ...own(conductor(shared)),
    ...absent({ "feeder.cable.cpcMm2": cable?.cpcMm2, "feeder.cable.lengthM": cable?.lengthM,
      "feeder.cable.operatingC": cable?.operatingC }), ...reactance(all)];
}

export function loop(all: Given): string[] {
  const { system } = all.from.supply;
  return [...own(fault(all.shared)), ...(system === undefined || system === "TT" ? [] : reactance(all))];
}
