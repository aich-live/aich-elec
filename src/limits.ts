// Turn the checks round: up to which run, source impedance and let-through energy a size holds.
// Each limit is the greatest double that its row in checkCircuit still passes.
import type { CircuitRow } from "./check.js";
import type { Device, Draft, Size } from "./choose.js";
import sqrt from "@stdlib/math-base-special-sqrt";
import {
  designCurrent, dropRow, faultRow, groupingWarnings, lineResistance, rate, thermalRow, type Refused,
} from "./criteria.js";
import type { Cable, Circuit, Load, Rules, Supply } from "./types.js";
import { validate, validateRated } from "./validate.js";

/** A supply whose fault data may be unknown. The earthing system decides which limit is given. */
export type OpenSupply = Pick<Supply, "phases" | "u0" | "lineVoltage" | "system">
  & { ze?: number; ra?: number; prospectiveA?: number };
export type OpenDraft = Omit<Draft, "cable"> & { cable: Omit<Draft["cable"], "lengthM"> & { lengthM?: number } };
export type OpenDevice = Pick<Device, "curve" | "inA"> & Partial<Device>;
export type OpenRules = Omit<Rules, "demand"> & Partial<Pick<Rules, "demand">>;

/** `lengthM` is the declared run, or else the longest one. A longer run leaves less for the source. */
export interface SourceLimit { ohm: number; lengthM: number }

export interface Limits {
  ib: number;
  /** At the declared method, temperature and grouping. No other limit repairs a failed or refused capacity. */
  capacity: CircuitRow["capacity"] | Refused;
  /** Greatest tabulated number of grouped circuits with enough capacity, null if one alone has too little. */
  grouping: number | null;
  /** Longest run for the voltage drop and, where ze is declared, for that ze. Null if no run passes. */
  lengthM: number | null;
  /** Greatest Ze and the run it holds at. Null on TT, or if none passes. */
  ze: SourceLimit | null;
  /** Greatest RA for the declared residual current. Null on TN, or without a residual current device. */
  ra: number | null;
  /** Greatest energy that both the line and the protective conductor withstand. */
  letThroughA2s: number;
  /** The warnings of checkCircuit at the declared grouping or at the greatest one. */
  warnings: string[];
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

function declared<T extends object>(input: T): T {
  return Object.fromEntries(Object.entries(input).filter(([, item]) => item !== undefined)) as T;
}

/**
 * Loads in amperes with an unknown power factor. The drop per metre, r cos φ + x sin φ, is greatest at
 * cos φ = r/|z|, where it is |z|. Both parts grow with the run, so this angle is the worst at every length.
 */
function worstAngle(loads: readonly Load[], cable: Cable): readonly Load[] {
  if (!("xOhmKm" in cable.drop) || loads.every(load => load.pf !== undefined)) return loads;
  const r = lineResistance({ ...cable, lengthM: 1 });
  const x = cable.drop.xOhmKm / 1000;
  const pf = r / sqrt(r * r + x * x);
  return loads.map(load => load.pf === undefined ? { ...load, pf } : load);
}

/** Fill the open fields with 1, so that every declared field meets the checks of a complete circuit. */
function complete(s: OpenSupply, draft: OpenDraft, size: Size, device: OpenDevice, rules: OpenRules) {
  if (!s || typeof s !== "object") throw new RangeError("supply");
  const { mm2, cpcMm2, drop } = size;
  const loads = !Array.isArray(draft.loads) ? draft.loads
    : draft.loads.map(load => load?.amps !== undefined && load.pf === undefined ? { ...load, pf: 1 } : load);
  const circuit: Circuit = { ...draft, loads, device: { breakingA: 1, letThroughA2s: 1, ...declared(device) },
    cable: { lengthM: 1, ...declared(draft.cable), mm2, cpcMm2, drop } };
  const supply = { prospectiveA: 1, [s.system === "TT" ? "ra" : "ze"]: 1, ...declared(s) } as Supply;
  const full = { ...rules, demand: { [draft.id]: 1, ...declared(rules.demand ?? {}) } };
  validate(supply, circuit, full, "complete");
  validateRated(circuit.cable, full.ratings);
  return { supply, circuit: { ...circuit, loads: worstAngle(draft.loads, circuit.cable) }, full };
}

type Capacity = Limits["capacity"];

/** The greatest tabulated grouping with enough capacity, and its row. */
function largestGroup(circuit: Circuit, rules: Rules, ib: number) {
  const { grouping: stated } = circuit.cable;
  let largest: { grouping: number; row: Capacity } | null = null;
  for (const grouping of [...rules.ratings.groupings ?? [stated]].sort((a, b) => a - b)) {
    const row = rate({ ...circuit, cable: { ...circuit.cable, grouping } }, rules, circuit.loads[0]!.phase, ib);
    if ("refused" in row) continue;
    if (!row.pass) break;
    largest = { grouping, row };
  }
  return largest;
}

/** A grouping between the two warns only if the greatest one does, because more circuits only lower the rating. */
function warningsOf({ cable }: Circuit, ib: number, capacity: Capacity, group: ReturnType<typeof largestGroup>) {
  const at = (row: Capacity, grouping: number): string[] =>
    "iz" in row ? groupingWarnings({ ...cable, grouping }, ib, row.iz) : [];
  return [...new Set([...at(capacity, cable.grouping), ...group ? at(group.row, group.grouping) : []])];
}

/** Longest run, and the source impedance or electrode resistance that its loop leaves. */
function faultLimits(s: OpenSupply, supply: Supply, circuit: Circuit, rules: Rules, declaredM?: number) {
  const ran = (lengthM: number): Circuit => ({ ...circuit, cable: { ...circuit.cable, lengthM } });
  const looped = supply.system !== "TT" && s.ze !== undefined;
  const lengthM = greatest(x => dropRow(supply, ran(x), rules, circuit.loads[0]!.phase).pass
    && (!looped || faultRow(supply, ran(x), rules).pass));
  const sourced = (field: "ze" | "ra", at: number) => greatest(x =>
    faultRow({ ...supply, [field]: x } as Supply, ran(at), rules).pass);
  if (supply.system === "TT") return { lengthM, ze: null, ra: circuit.rcd ? sourced("ra", 1) : null };
  const run = declaredM ?? lengthM;
  const ohm = run === null ? null : sourced("ze", run);
  return { lengthM, ze: run === null || ohm === null ? null : { ohm, lengthM: run }, ra: null };
}

export function circuitLimits(
  s: OpenSupply, draft: OpenDraft, size: Size, device: OpenDevice, rules: OpenRules,
): Limits {
  const { supply, circuit, full } = complete(s, draft, size, device, rules);
  const { phase } = circuit.loads[0]!;
  const ib = designCurrent(supply, circuit.loads, phase);
  const capacity = rate(circuit, full, phase, ib);
  const group = largestGroup(circuit, full, ib);
  return {
    ib, capacity, grouping: group?.grouping ?? null,
    ...faultLimits(s, supply, circuit, full, draft.cable.lengthM),
    letThroughA2s: greatest(x =>
      thermalRow({ ...circuit, device: { ...circuit.device, letThroughA2s: x } }).pass)!,
    warnings: warningsOf(circuit, ib, capacity, group),
  };
}
