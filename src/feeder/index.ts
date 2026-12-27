// Assess one cable between two boards. `to` is the origin of the next cable or circuit.
// A criterion with an absent input lists its paths. A present but invalid value raises a RangeError.
import type { Missing } from "../assess.js";
import {
  breakingRow, faultRow, groupingWarnings, lineResistance, protectiveResistance, rate, thermalRow,
} from "../criteria.js";
import { absent, breaking, reactive, thermal, verdict } from "../needs.js";
import type { Cable, Circuit, Declared, Supply } from "../types.js";
import { nonnegative, positive } from "../validate.js";
import { even, flowsOf, lineNames, neutralOf, valueAt, voltsLost, type Flow } from "./lines.js";
import { capacity, currents, given, loop, loss, onward, own, type Given } from "./needs.js";
import type {
  FarBoard, Feeder, FeederAssessment, FeederDrop, FeederFault, FeederRules, Line, LineDrop, LineLosses, OpenPoint, Origin,
} from "./types.js";
import { validateFeeder } from "./validate.js";

export type * from "./types.js";

const selectivity: OpenPoint = { code: "selectivity",
  text: "Whether only the nearest breaker trips is not checked. Above the magnetic threshold of the breaker before this "
    + "cable only its maker's selectivity tables can tell." };
const threeLines: readonly OpenPoint[] = [selectivity, { code: "simultaneous-currents",
  text: "The drop holds for these currents flowing together. A line can lose more while another, or a part of its loads, is "
    + "switched off, so assess those states as well and take the largest." }, { code: "equal-neutral",
  text: "The neutral is taken to have the section of the lines. A smaller neutral is not covered." }, { code: "harmonics",
  text: "Harmonic currents are not calculated. From a third harmonic of 15 % of the line current the cable carries "
    + "0.86 of its capacity, and above 33 % the neutral carries more than a line." }];
const flexible: OpenPoint = { code: "flexible-conductor",
  text: "The resistance is that of solid and stranded conductors. A flexible cable (IEC 60228 class 5) has up to 10 % more, "
    + "so its drop and fault loop read low." };
const zeroReactance: OpenPoint = { code: "zero-reactance",
  text: "The reactance of the cable is declared as 0, so the drop and the fault loop read low. At 35 mm² and a power factor of "
    + "0.8 the drop is 8.7 % too low." };

/** Most energy at any current between the 5 s current and the magnetic threshold, over that at the 5 s current. A bimetal alone,
 * t = τ·ln(I²/(I² - I0²)), would let I²t fall as I rises. The curves printed by Siemens flatten: read from them, I²t stays
 * within 3 % for C and rises by 10 to 11 % for D. For B the magnetic threshold comes before 5 s. */
const heatRise = { B: 1, C: 1, D: 1.11 };

/** A row without its fields. One current alone does not say which cable it is, so the row tells what to state. */
const openRow = (missing: readonly string[]): Missing => missing.includes("feeder.phases") ? { missing,
  reason: "One current can be that of a one-phase cable or the first of three. State phases: 1, or the current of every line." }
  : { missing };

/** What the verdict leaves out for these lines and this cable. */
function openPoints({ f, lines }: Given): readonly OpenPoint[] {
  const points = lines.length === 3 ? threeLines : [selectivity];
  const drop = f.cable?.drop;
  if (!drop || !("xOhmKm" in drop)) return points;
  const declared = f.cable?.ohmKm20 !== undefined && f.cable.cpcOhmKm20 !== undefined;
  const notes = declared ? points : [...points, flexible];
  return drop.xOhmKm === 0 ? [...notes, zeroReactance] : notes;
}

/** Losses of every line, or the fields they need. */
function losses(all: Given): Missing | Partial<Record<Line, LineDrop>> {
  const missing = loss(all);
  if (missing.length) return openRow(missing);
  const { from: { supply, lostPercent }, f, lines, shared } = all;
  const flows = flowsOf(lines, f);
  if (!reactive(shared) && !even(flows)) {
    return { missing: ["feeder.cable.drop.xOhmKm"],
      reason: "A coefficient in mV/A/m holds for one line or for three equal ones. Unequal lines need R and X." };
  }
  const volts = voltsLost(flows, f.cable as Cable);
  return Object.fromEntries(flows.map(({ line }, index): [Line, LineDrop] => {
    const vdPercent = 100 * volts[index]! / supply.u0!;
    const sum = valueAt(lostPercent, line)! + vdPercent;
    if (!Number.isFinite(sum)) throw new RangeError("vdPercent");
    return [line, { volts: volts[index]!, vdPercent, lostPercent: sum }];
  }));
}

function dropOf(lost: ReturnType<typeof losses>, limit: number | undefined): FeederDrop | Missing {
  const missing = absent({ "rules.maxDropPercent": limit });
  if ("missing" in lost) return { ...lost, missing: [...lost.missing, ...missing] };
  if (missing.length) return { missing };
  const [first, ...others] = lineNames.filter(line => lost[line]);
  const worst = others.reduce((most, line) =>
    lost[line]!.lostPercent > lost[most]!.lostPercent ? line : most, first!);
  const { lostPercent } = lost[worst]!;
  return { clause: "IEC 60364-5-52 Annex G", lines: lost, worst, lostPercent, limit: limit!,
    pass: lostPercent <= limit! };
}

/** Impedance of the line and protective conductors, both with the reactance of a line. */
function impedance(cable: Cable): number {
  const r = lineResistance(cable) + protectiveResistance(cable);
  const x = 2 * (cable.drop as { xOhmKm: number }).xOhmKm * cable.lengthM / 1000;
  return Math.sqrt(r * r + x * x);
}

/** On TN a distribution circuit has 5 s. A loop too high for the magnetic release is judged by the stated 5 s current,
 * which the cable must withstand until then. */
function faultOf(all: Given): FeederFault | Missing {
  const missing = loop(all);
  const coefficient = !!all.f.cable?.drop && "mvPerAmpM" in all.f.cable.drop;
  if (missing.length) {
    return coefficient && missing.includes("feeder.cable.drop.xOhmKm")
      ? { missing, reason: "A coefficient in mV/A/m does not give the reactance of the fault loop." } : { missing };
  }
  const { s, c, rules } = all.shared;
  const through = s.system === "TT" ? undefined : impedance(c.cable as Cable);
  const fast = faultRow(s as Supply, c as Circuit, { cmin: rules.cmin! }, through);
  if (fast.zs === null) return fast;
  const { magneticSeconds: seconds, ...row } = fast;
  const { trip5sA } = all.f.device!;
  if (row.pass) return { ...row, seconds };
  if (trip5sA === undefined) {
    return { missing: ["feeder.device.trip5sA"],
      reason: "The loop is too high for the magnetic release. A distribution circuit on TN may take 5 s, which needs the "
        + "current that trips this breaker within 5 s." };
  }
  const ia = Math.min(row.ia, trip5sA);
  const limit = positive(rules.cmin! * s.u0! / ia, "loop limit");
  const letThroughA2s = 5 * ia * ia * heatRise[c.device!.curve!];
  const { minimumMm2, pass } = thermalRow({ ...c, device: { ...c.device, letThroughA2s } } as Circuit);
  const [low, judged] = [row.zs <= limit, { ...row, seconds: 5, ia, limit, minimumMm2 }];
  return low && !pass ? { ...judged, pass,
    reason: "The loop is low enough. The line or protective conductor is too small to carry the fault current for 5 s." }
    : { ...judged, pass: low };
}

/** The board behind the cable. A one-phase board calls its only line L1. */
function handOn(all: Given, lost: ReturnType<typeof losses>): FarBoard {
  const { from: { supply }, f, lines } = all;
  const { ze, phases, ...rest } = supply as Declared<Supply> & { ze?: number };
  const known = lines.length === 1 && lines[0] === "L1" ? 1 : phases && lines.length ? lines.length : undefined;
  const through = supply.system !== "TT" && !onward(all).length
    ? positive(ze! + impedance(f.cable as Cable), "zs") : undefined;
  const fields = Object.entries({ ...rest, phases: known, ze: through }).filter(([, value]) => value !== undefined);
  const next = { supply: Object.fromEntries(fields) as Declared<Supply> };
  if ("missing" in lost) return next;
  const lostPercent: LineLosses = Object.fromEntries(lines.map(line =>
    [lines.length === 1 ? "L1" : line, lost[line]!.lostPercent]));
  return { ...next, lostPercent };
}

/** Rate the cable for the largest of its lines and its neutral. */
function capacityOf(all: Given, flows: readonly Flow[], ib: number | null) {
  const missing = capacity(all);
  if (missing.length) return openRow(missing);
  const { c, rules } = all.shared;
  return rate(c as Circuit, { ratings: rules.ratings! }, flows.length === 3 ? "ABC" : "L1", ib!);
}

export function assessFeeder(
  from: Origin, f: Declared<Feeder>, rules: Declared<FeederRules>,
): FeederAssessment {
  validateFeeder(from, f, rules);
  const all = given(from, f, rules);
  const { s, c } = all.shared;
  const flows = currents(all, false).length ? [] : flowsOf(all.lines, f);
  const neutralA = flows.length ? nonnegative(neutralOf(flows), "neutralA") : null;
  const ib = neutralA === null ? null : Math.max(neutralA, ...flows.map(({ amps }) => amps));
  const lost = losses(all);
  const withstand = own(thermal(all.shared));
  const interrupt = own(breaking(all.shared));
  const rows = {
    capacity: capacityOf(all, flows, ib),
    drop: dropOf(lost, rules.maxDropPercent),
    fault: faultOf(all),
    thermal: withstand.length ? { missing: withstand } : thermalRow(c as Circuit),
    breaking: interrupt.length ? { missing: interrupt } : breakingRow(s as Supply, c as Circuit),
  };
  const warnings = "iz" in rows.capacity ? groupingWarnings(f.cable as Cable, ib!, rows.capacity.iz) : [];
  return { ...rows, ib, neutralA, warnings, pass: verdict(Object.values(rows)),
    open: openPoints(all), to: handOn(all, lost) };
}
