// Turn the checks round: up to which run, source impedance and let-through energy a size holds.
// Each limit is the greatest double that its row in checkCircuit still passes.
import type { CircuitRow } from "./check.js";
import type { Device, Draft, Size } from "./choose.js";
import { designCurrent, dropRow, faultRow, rate, thermalRow, type Refused } from "./criteria.js";
import type { Circuit, Rules, Supply } from "./types.js";
import { validate, validateRated } from "./validate.js";

/** A supply whose fault data may be unknown. The earthing system decides which limit is given. */
export type OpenSupply = Pick<Supply, "phases" | "u0" | "lineVoltage" | "system">
  & { ze?: number; ra?: number; prospectiveA?: number };
export type OpenDraft = Omit<Draft, "cable"> & { cable: Omit<Draft["cable"], "lengthM"> & { lengthM?: number } };
export type OpenDevice = Pick<Device, "curve" | "inA"> & Partial<Device>;
export type OpenRules = Omit<Rules, "demand"> & Partial<Pick<Rules, "demand">>;

export interface Limits {
  ib: number;
  /** At the declared method, temperature and grouping. No other limit repairs a failed or refused capacity. */
  capacity: CircuitRow["capacity"] | Refused;
  /** Greatest tabulated number of grouped circuits with enough capacity, null if one alone has too little. */
  grouping: number | null;
  /** Longest run for the voltage drop and, where ze is declared, for the loop. Null if no run passes. */
  lengthM: number | null;
  /** Greatest Ze at the declared run, or else at the longest one. Null on TT, or if none passes. */
  ze: number | null;
  /** Greatest RA for the declared residual current. Null on TN, or without a residual current device. */
  ra: number | null;
  /** Greatest energy that both the line and the protective conductor withstand. */
  letThroughA2s: number;
}

const bits = new BigInt64Array(1);
const value = new Float64Array(bits.buffer);
function toBits(x: number): bigint {
  value[0] = x;
  return bits[0]!;
}
function fromBits(x: bigint): number {
  bits[0] = x;
  return value[0]!;
}
// Far outside any circuit, and far enough inside the doubles that no product underflows or overflows.
const [floor, ceiling] = [1e-30, 1e30];

/**
 * Greatest double that passes. Positive doubles are ordered like their bits, and every row is
 * monotone in the value sought, so halving the bits ends on two neighbours.
 */
function greatest(passes: (x: number) => boolean): number | null {
  if (!passes(floor)) return null;
  if (passes(ceiling)) throw new RangeError("Unbounded limit");
  let [low, high] = [toBits(floor), toBits(ceiling)];
  while (high - low > 1n) {
    const middle = (low + high) / 2n;
    if (passes(fromBits(middle))) low = middle;
    else high = middle;
  }
  return fromBits(low);
}

/** Fill the open fields with 1, so that every declared field meets the checks of a complete circuit. */
function complete(s: OpenSupply, draft: OpenDraft, size: Size, device: OpenDevice, rules: OpenRules) {
  const { mm2, cpcMm2, drop } = size;
  const circuit: Circuit = { ...draft, device: { breakingA: 1, letThroughA2s: 1, ...declared(device) },
    cable: { lengthM: 1, ...declared(draft.cable), mm2, cpcMm2, drop } };
  const supply = { prospectiveA: 1, [s.system === "TT" ? "ra" : "ze"]: 1, ...declared(s) } as Supply;
  const full = { ...rules, demand: { [draft.id]: 1, ...declared(rules.demand ?? {}) } };
  validate(supply, circuit, full, "complete");
  validateRated(circuit.cable, full.ratings);
  return { supply, circuit, full };
}
function declared<T extends object>(input: T): T {
  return Object.fromEntries(Object.entries(input).filter(([, item]) => item !== undefined)) as T;
}

function largestGroup(circuit: Circuit, rules: Rules, ib: number): number | null {
  const { grouping: stated } = circuit.cable;
  let largest: number | null = null;
  for (const grouping of [...rules.ratings.groupings ?? [stated]].sort((a, b) => a - b)) {
    const row = rate({ ...circuit, cable: { ...circuit.cable, grouping } }, rules, circuit.loads[0]!.phase, ib);
    if ("refused" in row) continue;
    if (!row.pass) break;
    largest = grouping;
  }
  return largest;
}

export function circuitLimits(
  s: OpenSupply, draft: OpenDraft, size: Size, device: OpenDevice, rules: OpenRules,
): Limits {
  const { supply, circuit, full } = complete(s, draft, size, device, rules);
  const { phase } = circuit.loads[0]!;
  const ib = designCurrent(supply, circuit.loads, phase);
  const ran = (lengthM: number): Circuit => ({ ...circuit, cable: { ...circuit.cable, lengthM } });
  const tt = supply.system === "TT";
  const looped = !tt && s.ze !== undefined;
  const lengthM = greatest(x => dropRow(supply, ran(x), full, phase).pass
    && (!looped || faultRow(supply, ran(x), full).pass));
  const run = draft.cable.lengthM ?? lengthM;
  const sourced = (field: "ze" | "ra") => (x: number): boolean =>
    faultRow({ ...supply, [field]: x } as Supply, ran(run ?? 1), full).pass;
  return {
    ib, lengthM,
    capacity: rate(circuit, full, phase, ib),
    grouping: largestGroup(circuit, full, ib),
    ze: tt || run === null ? null : greatest(sourced("ze")),
    ra: tt && circuit.rcd ? greatest(sourced("ra")) : null,
    letThroughA2s: greatest(x =>
      thermalRow({ ...circuit, device: { ...circuit.device, letThroughA2s: x } }).pass)!,
  };
}
