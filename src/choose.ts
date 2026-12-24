// Choose the smallest offered device and cable size that pass every criterion.
// The search calls checkCircuit. It holds no default device, size, load or limit.
import { checkCircuit, type CircuitRow } from "./check.js";
import { designCurrent } from "./criteria.js";
import type { Cable, Circuit, Criterion, Rules, Supply } from "./types.js";
import { validate } from "./validate.js";

export type Device = Circuit["device"];
export type Size = Pick<Cable, "mm2" | "cpcMm2" | "drop">;
export type Draft = Omit<Circuit, "device" | "cable"> & { cable: Omit<Cable, keyof Size> };
export interface Offer { devices: readonly Device[]; sizes: readonly Size[] }
export interface Trial { inA: number; mm2: number; failed: readonly Criterion[] }

/** `unrated` lists the offered areas the rating provider has no value for, smallest first. */
export type Choice =
  | { status: "chosen"; circuit: Circuit; row: CircuitRow; smaller: Trial | null; unrated: readonly number[] }
  | { status: "above devices"; ib: number; largestA: number }
  | { status: "no size"; ib: number; trials: readonly Trial[]; unrated: readonly number[] };

const criteria: readonly Criterion[] = ["capacity", "drop", "fault", "thermal", "breaking"];

function complete(draft: Draft, device: Device, size: Size): Circuit {
  const { mm2, cpcMm2, drop } = size;
  return { ...draft, device, cable: { ...draft.cable, mm2, cpcMm2, drop } };
}

function distinct(keys: readonly unknown[], name: string): void {
  if (!keys.length || new Set(keys).size !== keys.length) {
    throw new RangeError(`Expected distinct offered ${name}`);
  }
}

/** Validate the draft with every offered part, also those the search would not reach. */
function validateOffer(s: Supply, draft: Draft, { devices, sizes }: Offer, rules: Rules): void {
  distinct(sizes.map(size => size.mm2), "sizes");
  distinct(devices.map(d => [d.curve, d.inA, d.breakingA, d.letThroughA2s].join()), "devices");
  for (const device of devices) validate(s, complete(draft, device, sizes[0]!), rules, "complete");
  for (const size of sizes) validate(s, complete(draft, devices[0]!, size), rules, "complete");
}

/** Split sizes by whether the provider rates them. With none rated its last refusal stands. */
function rate(draft: Draft, offer: Offer, rules: Rules) {
  const rated: Size[] = [];
  const unrated: number[] = [];
  let refusal: RangeError | undefined;
  for (const size of [...offer.sizes].sort((a, b) => a.mm2 - b.mm2)) {
    try {
      rules.ratings.factors({ ...draft.cable, mm2: size.mm2 }, draft.loads[0]!.phase === "ABC");
      rated.push(size);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      unrated.push(size.mm2);
      refusal = error;
    }
  }
  if (!rated.length) throw refusal!;
  return { rated, unrated };
}

/**
 * Devices are tried by rating, then sizes by area. Devices of one rating keep the order of the offer.
 */
export function chooseCircuit(s: Supply, draft: Draft, offer: Offer, rules: Rules): Choice {
  validateOffer(s, draft, offer, rules);
  const { rated, unrated } = rate(draft, offer, rules);
  const devices = [...offer.devices].sort((a, b) => a.inA - b.inA);
  const ib = designCurrent(s, draft.loads, draft.loads[0]!.phase);
  const largestA = devices.at(-1)!.inA;
  if (ib > largestA) return { status: "above devices", ib, largestA };
  const trials: Trial[] = [];
  for (const device of devices.filter(item => item.inA >= ib)) {
    let smaller: Trial | null = null;
    for (const size of rated) {
      const circuit = complete(draft, device, size);
      const row = checkCircuit(s, circuit, rules);
      if (row.pass) return { status: "chosen", circuit, row, smaller, unrated };
      smaller = { inA: device.inA, mm2: size.mm2, failed: criteria.filter(name => !row[name].pass) };
      trials.push(smaller);
    }
  }
  return { status: "no size", ib, trials, unrated };
}
