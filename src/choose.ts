// Choose the smallest offered device rating and cable size that pass every criterion.
// The search calls checkCircuit. It holds no default device, size, load or limit.
import { checkCircuit, type CircuitRow } from "./check.js";
import { designCurrent } from "./criteria.js";
import type { Cable, Circuit, Criterion, Rules, Supply } from "./types.js";
import { forSize, validate } from "./validate.js";

export type Device = Circuit["device"];
export type Size = Pick<Cable, "mm2" | "cpcMm2" | "drop" | "ohmKm20" | "cpcOhmKm20">;
export type Draft = Omit<Circuit, "device" | "cable"> & { cable: Omit<Cable, keyof Size> };
export interface Offer { devices: readonly Device[]; sizes: readonly Size[] }
export interface Trial {
  inA: number; curve: Device["curve"]; mm2: number; cpcMm2: number; failed: readonly Criterion[];
}

/** `unrated` lists the offered areas the rating provider has no value for, smallest first. */
export type Choice =
  | { status: "chosen"; circuit: Circuit; row: CircuitRow; smaller: Trial | null; unrated: readonly number[] }
  | { status: "above devices"; ib: number; largestA: number }
  | { status: "no size"; ib: number; trials: readonly Trial[]; unrated: readonly number[] };

const criteria: readonly Criterion[] = ["capacity", "drop", "fault", "thermal", "breaking"];

function complete(draft: Draft, device: Device, size: Size): Circuit {
  return { ...draft, device, cable: { ...draft.cable, ...forSize(draft.cable, size) } };
}

function distinct(keys: readonly unknown[], name: string): void {
  if (!keys.length || new Set(keys).size !== keys.length) {
    throw new RangeError(`Expected distinct offered ${name}`);
  }
}

/** Validate the draft with every offered part, also those the search would not reach. */
function validateOffer(s: Supply, draft: Draft, { devices, sizes }: Offer, rules: Rules): void {
  distinct(sizes.map(({ mm2, cpcMm2 }) => [mm2, cpcMm2].join()), "sizes");
  distinct(devices.map(d => [d.curve, d.inA, d.breakingA, d.letThroughA2s].join()), "devices");
  for (const device of devices) validate(s, complete(draft, device, sizes[0]!), rules, "complete");
  for (const size of sizes) validate(s, complete(draft, devices[0]!, size), rules, "complete");
}

/** Split sizes by whether the provider rates them. With none rated its last refusal stands. */
function rate(draft: Draft, offer: Offer, rules: Rules) {
  const rated: Size[] = [];
  const unrated = new Set<number>();
  let refusal: RangeError | undefined;
  for (const size of [...offer.sizes].sort((a, b) => a.mm2 - b.mm2 || a.cpcMm2 - b.cpcMm2)) {
    try {
      rules.ratings.factors({ ...draft.cable, mm2: size.mm2 }, draft.loads[0]!.phase === "ABC");
      rated.push(size);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      unrated.add(size.mm2);
      refusal = error;
    }
  }
  if (!rated.length) throw refusal!;
  return { rated, unrated: [...unrated] };
}

/** The first passing pair of one device rating, by size and then in the order of the offer. */
function smallest(s: Supply, draft: Draft, devices: readonly Device[], sizes: readonly Size[], rules: Rules,
  trials: Trial[]) {
  const before = new Map<Device, Trial>();
  for (const size of sizes) {
    for (const device of devices) {
      const circuit = complete(draft, device, size);
      const row = checkCircuit(s, circuit, rules);
      if (row.pass) return { circuit, row, smaller: before.get(device) ?? null };
      const trial = { inA: device.inA, curve: device.curve, mm2: size.mm2, cpcMm2: size.cpcMm2,
        failed: criteria.filter(name => !row[name].pass) };
      before.set(device, trial);
      trials.push(trial);
    }
  }
  return null;
}

/**
 * Device ratings are tried in ascending order, and every size with each device of a rating before the next.
 * Sizes are ordered by line and then protective conductor. The order of the offer only breaks a tie.
 */
export function chooseCircuit(s: Supply, draft: Draft, offer: Offer, rules: Rules): Choice {
  validateOffer(s, draft, offer, rules);
  const { rated, unrated } = rate(draft, offer, rules);
  const ratings = [...new Set(offer.devices.map(device => device.inA))].sort((a, b) => a - b);
  const ib = designCurrent(s, draft.loads, draft.loads[0]!.phase);
  const largestA = ratings.at(-1)!;
  if (ib > largestA) return { status: "above devices", ib, largestA };
  const trials: Trial[] = [];
  for (const inA of ratings.filter(value => value >= ib)) {
    const devices = offer.devices.filter(device => device.inA === inA);
    const found = smallest(s, draft, devices, rated, rules, trials);
    if (found) return { status: "chosen", ...found, unrated };
  }
  return { status: "no size", ib, trials, unrated };
}
