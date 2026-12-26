// Range checks of a feeder's own fields. The supply, cable, device and rules are checked as for a circuit.
import { conventional } from "../data/protection.js";
import type { Declared } from "../types.js";
import { nonnegative, positive, validate, validateRated } from "../validate.js";
import { lineNames, linesOf, valueAt } from "./lines.js";
import type { Feeder, FeederRules, Line, LineLosses, Lines, Origin } from "./types.js";

function object(value: unknown, name: string): void {
  if (!value || typeof value !== "object") throw new RangeError(name);
}

/** Check the values of each line, and that no other line is named than those `allowed`. */
function each(
  values: LineLosses | Declared<Lines>, allowed: readonly Line[], name: string, check: (value: number, name: string) => void,
): void {
  object(values, name);
  for (const key of Object.keys(values)) {
    const line = allowed.find(item => item === key);
    if (!line) throw new RangeError(name);
    const value = valueAt(values, line);
    if (value !== undefined) check(value, name);
  }
}

function amps(f: Declared<Feeder>, allowed: readonly Line[]): void {
  if (f.amps === undefined) return;
  each(f.amps, allowed, "amps", nonnegative);
  const values = linesOf(f.amps).map(line => valueAt(f.amps, line));
  if (values.length && values.every(value => value === 0)) throw new RangeError("amps");
}

function powerFactor(f: Declared<Feeder>, allowed: readonly Line[]): void {
  const factor = (value: number): void => { positive(value, "pf", 1); };
  if (typeof f.pf === "number") factor(f.pf);
  else if (f.pf !== undefined) each(f.pf, f.amps ? linesOf(f.amps) : allowed, "pf", factor);
}

function lost({ lostPercent }: Origin, allowed: readonly Line[]): void {
  if (lostPercent === undefined || lostPercent === 0) return;
  each(lostPercent, allowed, "lostPercent", value => {
    // Negative on a line that the neutral of a cable before it has raised.
    if (!Number.isFinite(value) || value >= 100) throw new RangeError("lostPercent");
  });
}

export function validateFeeder(from: Origin, f: Declared<Feeder>, rules: Declared<FeederRules>): void {
  object(from, "from");
  object(f, "feeder");
  object(rules, "rules");
  const { id, cable, device, rcd } = f;
  validate(from.supply, { id, cable, device, rcd }, rules, "declared");
  validateRated(cable, rules.ratings);
  const allowed: readonly Line[] = from.supply.phases === 1 ? ["L1"] : lineNames;
  amps(f, allowed);
  powerFactor(f, allowed);
  lost(from, allowed);
  const { inA, trip5sA } = device ?? {};
  if (trip5sA === undefined) return;
  // At its conventional tripping current a breaker may take an hour or two, so that is no 5 s current.
  if (positive(trip5sA, "trip5sA") <= conventional * (inA ?? 0)) throw new RangeError("trip5sA");
}
