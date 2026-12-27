// Range checks of declared values, shared by every entry point.
// "complete" refuses an absent field. "declared" checks only the fields that are present.
import { magnetic } from "./data/protection.js";
import type { Size } from "./choose.js";
import type { Cable, Circuit, Declared, Load, Ratings, Rules, Supply } from "./types.js";

export type Mode = "complete" | "declared";
type Part<T> = Declared<T> | undefined;

export function positive(value: number, name: string, max = Infinity): number {
  if (!Number.isFinite(value) || value <= 0 || value > max) throw new RangeError(name);
  return value;
}

export function nonnegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(name);
  return value;
}

/** Skip an absent value unless the input must be complete. */
function guard(mode: Mode) {
  const skip = (value: unknown): boolean => value === undefined && mode === "declared";
  return {
    skip,
    positive(value: number | undefined, name: string, max?: number): void {
      if (!skip(value)) positive(value!, name, max);
    },
    one(value: unknown, allowed: readonly unknown[], name: string): void {
      if (!skip(value) && !allowed.includes(value)) throw new RangeError(name);
    },
    object(value: unknown, name: string): void {
      if (!skip(value) && (!value || typeof value !== "object")) throw new RangeError(name);
    },
  };
}
type Guard = ReturnType<typeof guard>;
const guards = { complete: guard("complete"), declared: guard("declared") };
const phaseNames = ["L1", "L2", "L3", "ABC"];
const curves = Object.keys(magnetic);
const materials = ["Cu", "Al"];
const insulations = ["PVC", "XLPE"];

function phases(s: Part<Supply>, loads: Part<Circuit["loads"]>, check: Guard): void {
  const name = "Invalid or mixed circuit phases";
  const supplied = s?.phases;
  if (!check.skip(supplied) && supplied !== 1 && supplied !== 3) throw new RangeError(name);
  let known: string | undefined;
  if (loads) {
    for (const item of loads) {
      const phase = item?.phase;
      check.one(phase, phaseNames, name);
      if (phase === undefined) continue;
      if ((known !== undefined && phase !== known) || (supplied === 1 && phase !== "L1")) {
        throw new RangeError(name);
      }
      known = phase;
    }
  }
}

function supply(s: Part<Supply>, check: Guard): void {
  const system = s?.system;
  if (!check.skip(system) && system !== "TN-S" && system !== "TN-C-S" && system !== "TT") {
    throw new RangeError("system");
  }
  check.positive(s?.u0, "u0");
  check.positive(s?.lineVoltage, "lineVoltage");
  if (s?.system !== "TT") check.positive(s?.ze, "ze");
  check.positive(s?.prospectiveA, "prospectiveA");
}

function protection(c: Declared<Circuit>, check: Guard): void {
  if (c.rcd !== undefined) {
    check.object(c.rcd, "rcd");
    check.positive(c.rcd.deltaA, "deltaA");
    const { type } = c.rcd;
    if (!check.skip(type) && (typeof type !== "string" || !type.trim())) throw new RangeError("RCD type");
  }
  check.object(c.device, "device");
  check.positive(c.device?.inA, "inA");
  check.positive(c.device?.breakingA, "breakingA");
  check.positive(c.device?.letThroughA2s, "letThroughA2s");
  check.one(c.device?.curve, curves, "curve");
}

function cable(c: Part<Circuit["cable"]>, check: Guard): void {
  check.one(c?.material, materials, "Unsupported conductor");
  check.one(c?.insulation, insulations, "Unsupported conductor");
  check.positive(c?.mm2, "mm2", 300);
  check.positive(c?.cpcMm2, "cpcMm2", 300);
  check.positive(c?.lengthM, "lengthM");
  if (c?.ohmKm20 !== undefined) positive(c.ohmKm20, "ohmKm20");
  if (c?.cpcOhmKm20 !== undefined) positive(c.cpcOhmKm20, "cpcOhmKm20");
  const { grouping, ambientC, operatingC } = c ?? {};
  if (!check.skip(grouping) && (!Number.isSafeInteger(grouping) || grouping! < 1)) {
    throw new RangeError("grouping");
  }
  if (!check.skip(ambientC) && !Number.isFinite(ambientC)) throw new RangeError("ambientC");
  if (operatingC! < ambientC!) throw new RangeError("ambientC");
  check.positive(operatingC, "operatingC");
  if (c?.ci !== undefined) positive(c.ci, "ci", 1);
}

function load(value: Declared<Load>, needsPf: boolean, check: Guard): void {
  check.object(value, "Load units");
  if (!value) throw new RangeError("Load units");
  const { amps, watts, pf } = value;
  const both = amps !== undefined && watts !== undefined;
  const neither = amps === undefined && watts === undefined;
  if (both || (neither && !check.skip(undefined))) throw new RangeError("Load units");
  if (pf !== undefined) positive(pf, "pf", 1);
  else if ((needsPf || watts !== undefined) && !check.skip(pf)) throw new RangeError("Missing pf");
  if (watts !== undefined) positive(watts, "watts");
  if (amps !== undefined) positive(amps, "amps");
}

function loadsAndDrop(c: Declared<Circuit>, check: Guard): void {
  const drop: { mvPerAmpM?: number; xOhmKm?: number } = c.cable?.drop ?? {};
  const [tabulated, reactive] = ["mvPerAmpM" in drop, "xOhmKm" in drop];
  if ((tabulated && reactive) || (tabulated === reactive && !check.skip(undefined))) {
    throw new RangeError("Drop method");
  }
  for (const item of c.loads ?? []) load(item, reactive, check);
  if (tabulated) check.positive(drop.mvPerAmpM, "mvPerAmpM");
  if (reactive && !check.skip(drop.xOhmKm)) nonnegative(drop.xOhmKm!, "xOhmKm");
}

function limits(id: string | undefined, rules: Part<Rules>, check: Guard): void {
  check.positive(rules?.maxDropPercent, "maxDropPercent", 100);
  check.positive(rules?.cmin, "cmin", 1);
  const { demand } = rules ?? {};
  const factor = id !== undefined && demand && Object.hasOwn(demand, id) ? demand[id] : undefined;
  if (factor === undefined && !check.skip(factor)) throw new RangeError("Missing demand factor");
  check.positive(factor, "demand", 1);
  check.object(rules?.ratings, "ratings");
}

export function validate(s: Part<Supply>, c: Part<Circuit>, rules: Part<Rules>, mode: Mode): void {
  const check = guards[mode];
  if (!s || typeof s !== "object") throw new RangeError("supply");
  const circuit = c ?? {};
  const { id, loads } = circuit;
  if (!check.skip(id) && (typeof id !== "string" || !id.trim())) throw new RangeError("Missing circuit id");
  const listed = loads === undefined ? mode === "declared" : Array.isArray(loads);
  if (!listed || (mode === "complete" && !loads?.length)) throw new RangeError("Expected non-empty loads");
  check.object(circuit.cable, "Missing cable.drop");
  check.object(circuit.cable?.drop, "Missing cable.drop");
  phases(s, loads, check);
  supply(s, check);
  limits(id, rules, check);
  protection(circuit, check);
  cable(circuit.cable, check);
  loadsAndDrop(circuit, check);
  if (s.system !== "TN-S" && s.system !== "TN-C-S") check.positive((s as { ra?: number }).ra, "ra");
}

export const needsSoil = (cable: Part<Circuit["cable"]>, ratings: Ratings | undefined): boolean =>
  cable?.method !== undefined && !!ratings?.soilMethods?.includes(cable.method);

/** These two fields reach only the provider, whose refusal must not hide an invalid value. */
export function validateRated(cable: Part<Circuit["cable"]>, ratings: Ratings | undefined): void {
  const { method, soilResistivity } = cable ?? {};
  if (method !== undefined && typeof method !== "string") throw new RangeError("method");
  if (soilResistivity !== undefined && needsSoil(cable, ratings)) positive(soilResistivity, "soilResistivity");
}

/** Resistances belong to an offered pair of conductors, never to the common draft. */
export function forSize(draft: Partial<Cable>, size: Size): Size {
  if (draft?.ohmKm20 !== undefined || draft?.cpcOhmKm20 !== undefined) {
    throw new RangeError("State ohmKm20 and cpcOhmKm20 on the size");
  }
  const { mm2, cpcMm2, drop, ohmKm20, cpcOhmKm20 } = size;
  const chosen: Size = { mm2, cpcMm2, drop };
  if (ohmKm20 !== undefined) chosen.ohmKm20 = ohmKm20;
  if (cpcOhmKm20 !== undefined) chosen.cpcOhmKm20 = cpcOhmKm20;
  return chosen;
}
