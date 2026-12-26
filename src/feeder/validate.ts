// Range checks of a feeder's own fields. The supply, cable, device and rules are checked as for a circuit.
import { conventional } from "../data/protection.js";
import type { Declared } from "../types.js";
import { nonnegative, positive, validate, validateRated } from "../validate.js";
import { lineNames, linesOf, statedLines, valueAt } from "./lines.js";
import type { Feeder, FeederRules, Line, LineLosses, Lines, Origin } from "./types.js";

function object(value: unknown, name: string): void {
  if (!value || typeof value !== "object") throw new RangeError(name);
}

/** Check the values of each line, and that no other line is named than those `allowed`. */
function each(
  values: LineLosses | Declared<Lines>, allowed: readonly Line[], name: string, check: (value: number, name: string) => void,
): void {
  object(values, name);
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    if (!allowed.some(line => line === key)) throw new RangeError(name);
    check(value, name);
  }
}

/** A one-phase supply has no three-phase cable, and a one-phase cable has one line. */
function phases({ supply }: Origin, f: Declared<Feeder>): void {
  if (f.phases === undefined) return;
  if (f.phases !== 1 && (f.phases !== 3 || supply.phases === 1)) throw new RangeError("phases");
}

function amps(from: Origin, f: Declared<Feeder>, allowed: readonly Line[]): void {
  if (f.amps === undefined) return;
  each(f.amps, allowed, "amps", nonnegative);
  if (f.phases === 1 && statedLines(f.amps).length > 1) throw new RangeError("amps");
  const values = linesOf(from, f).map(line => valueAt(f.amps, line));
  if (values.length && values.every(value => value === 0)) throw new RangeError("amps");
}

function powerFactor(from: Origin, f: Declared<Feeder>, allowed: readonly Line[]): void {
  const factor = (value: number): void => { positive(value, "pf", 1); };
  const lines = linesOf(from, f);
  if (typeof f.pf === "number") factor(f.pf);
  else if (f.pf !== undefined) each(f.pf, lines.length ? lines : allowed, "pf", factor);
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
  phases(from, f);
  amps(from, f, allowed);
  powerFactor(from, f, allowed);
  lost(from, allowed);
  const { inA, trip5sA } = device ?? {};
  if (trip5sA === undefined) return;
  // At its conventional tripping current a breaker may take an hour or two, so that is no 5 s current.
  if (positive(trip5sA, "trip5sA") <= conventional * (inA ?? 0)) throw new RangeError("trip5sA");
}
