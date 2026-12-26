// Currents of unequal lines with their neutral. L1, L2 and L3 follow each other by 120° in this order.
import sqrt from "@stdlib/math-base-special-sqrt";
import { lineResistance } from "../criteria.js";
import type { Cable, Declared } from "../types.js";
import type { Feeder, Line, LineLosses, Lines, Origin } from "./types.js";

export const lineNames: readonly Line[] = ["L1", "L2", "L3"];
const sin120 = sqrt(3) / 2;

export const valueAt = (values: number | LineLosses | Declared<Lines> | undefined, line: Line): number | undefined =>
  typeof values === "number" ? values : (values as LineLosses | undefined)?.[line];

/** The lines with a current. JSON drops a field that is undefined, so that is the same as an absent one. */
export const statedLines = (amps: Declared<Lines> | undefined): readonly Line[] =>
  lineNames.filter(line => valueAt(amps, line) !== undefined);

/** The lines of a cable, or none while they are unknown: one current can be a one-phase cable or the first of three. */
export function linesOf({ supply }: Origin, f: Declared<Feeder>): readonly Line[] {
  const stated = statedLines(f.amps);
  const phases = supply.phases === 1 ? 1 : f.phases;
  if (phases === 1) return stated;
  return stated.length > 1 || (stated.length && phases === 3) ? lineNames : [];
}

/** `sin` is the sine of the angle by which the current lags its own line. */
export interface Flow { line: Line; amps: number; pf: number; sin: number }

/** An absent power factor gives NaN, which no caller reads: the needed fields are listed first. */
export function flowsOf(lines: readonly Line[], { amps, pf }: Declared<Feeder>): Flow[] {
  return lines.map(line => {
    const factor = valueAt(pf, line) ?? NaN;
    return { line, amps: valueAt(amps, line)!, pf: factor, sin: sqrt(1 - factor * factor) };
  });
}

/** The parts of a current in phase with a line's voltage and 90° behind it. */
function seen({ line, amps, pf, sin }: Flow, from: Line): readonly [number, number] {
  const [active, lagging] = [amps * pf, amps * sin];
  const step = (lineNames.indexOf(line) - lineNames.indexOf(from) + 3) % 3;
  if (!step) return [active, lagging];
  // One step is 120° behind, two are 120° ahead. The cosine is -1/2 for both.
  const turn = step === 1 ? -sin120 : sin120;
  return [turn * lagging - active / 2, -turn * active - lagging / 2];
}

/** Current in the neutral. In a one-phase cable it is that of the line. */
export function neutralOf(flows: readonly Flow[]): number {
  if (flows.length === 1) return flows[0]!.amps;
  let [active, lagging] = [0, 0];
  for (const flow of flows) {
    const [a, l] = seen(flow, "L1");
    active += a;
    lagging += l;
  }
  return sqrt(active * active + lagging * lagging);
}

/** Whether a coefficient in mV/A/m describes this cable: it holds for one line, or for three that are equal. */
export const even = (flows: readonly Flow[]): boolean =>
  flows.every(({ amps, pf }) => flows.length === 1 || (amps === flows[0]!.amps && pf === flows[0]!.pf));

/**
 * Volts lost between line and neutral in one cable, for each flow. The line and the neutral, which is taken to have the
 * same section, each lose the part in phase with the line's voltage. A coefficient of three lines is line to line.
 */
export function voltsLost(flows: readonly Flow[], cable: Cable): number[] {
  const { drop, lengthM } = cable;
  if ("mvPerAmpM" in drop) {
    const share = flows.length === 1 ? 1 : sqrt(3);
    return flows.map(({ amps }) => drop.mvPerAmpM * lengthM * amps / 1000 / share);
  }
  const r = lineResistance(cable);
  const x = drop.xOhmKm * lengthM / 1000;
  return flows.map(({ line, amps, pf, sin }) => {
    let volts = 2 * amps * (r * pf + x * sin);
    for (const other of flows) {
      if (other.line === line) continue;
      const [active, lagging] = seen(other, line);
      volts += r * active + x * lagging;
    }
    return volts;
  });
}
