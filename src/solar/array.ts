// Strings of a whole array against one inverter.
// A verdict is null while an input it needs is missing.
import {
  atMost, clauses, counted, designCurrent, inputCurrent, nonnegative, positive, reverseCurrent, seriesChecks,
  shortCircuit, trackerAt, validateCell, validateModule, verdict,
} from "./limits.js";
import type { CellRange, Check, InputWarning, Inverter, MixedWarning, PvModule, PvString } from "./types.js";
import { inputWarnings, mixedWarnings } from "./warnings.js";

// Copper, per °C, EDL Table 6.14.1b (IACS), as in the AC calculation. Its link is in README.
const copperPerC = 0.00393;

// Return the module count of a string on one plane and in one shading class.
function seriesCount(s: PvString): number {
  const first = s.parts?.[0];
  if (!first) throw new RangeError(`string ${s.id}: no modules`);
  let count = 0;
  for (const part of s.parts) {
    if (!part.plane?.trim() || !part.shading?.trim()) {
      throw new RangeError(`string ${s.id}: missing plane or shading`);
    }
    if (part.plane !== first.plane) throw new RangeError(`string ${s.id}: mixed planes`);
    if (part.shading !== first.shading) throw new RangeError(`string ${s.id}: mixed shading classes`);
    count += counted(part.count, `string ${s.id}: count`);
  }
  return count;
}

const sameModule = (a: PvModule, b: PvModule) =>
  a.vocV === b.vocV && a.vmpV === b.vmpV && a.iscA === b.iscA && a.impA === b.impA
  && a.betaVocPerC === b.betaVocPerC && a.betaVmpPerC === b.betaVmpPerC
  && a.maxSystemV === b.maxSystemV && a.seriesFuseA === b.seriesFuseA
  && a.currentFactor === b.currentFactor;

// Without a fuse the module carries the current of the other strings. With one, the fuse limits it.
function overcurrent(s: PvString, parallel: number) {
  const { module: m, fuseA } = s;
  if (fuseA === undefined) {
    return { reverse: atMost(clauses.reverse, reverseCurrent(m, parallel), m.seriesFuseA), fuse: null };
  }
  positive(fuseA, `string ${s.id}: fuseA`);
  // Above 1.5 and below 2.4 times Isc: IEC 60364-7-712:2017 712.433.1.101.2, quoted by EIG,
  // "PV System: how to ensure safety during normal operation".
  // The fuse must also carry the design current, which passes 1.5 × Isc above a current factor of 1.2.
  const quoted = 1.5 * m.iscA;
  const own = designCurrent(m);
  const min = Math.max(quoted, own);
  const max = 2.4 * m.iscA;
  return {
    reverse: atMost(clauses.reverse, fuseA, m.seriesFuseA),
    fuse: { clause: own > quoted ? clauses.bifacialFuse : clauses.fuse, value: fuseA, min, max, pass: fuseA > min && fuseA < max },
  };
}

function capacity(s: PvString, parallel: number): Check {
  const own = designCurrent(s.module);
  const fault = s.fuseA === undefined ? reverseCurrent(s.module, parallel) : s.fuseA;
  const rated = s.cable?.ratedA;
  const limit = rated === undefined ? null : positive(rated, `string ${s.id}: ratedA`);
  return atMost(clauses.capacity, Math.max(own, fault), limit);
}

function drop(s: PvString, count: number, maxPercent: number | undefined): Check {
  const limit = maxPercent === undefined ? null : positive(maxPercent, "maxDropPercent");
  if (!s.cable) return atMost(clauses.drop, null, limit);
  const { ohmKm20, lengthM, conductorC } = s.cable;
  if (!(conductorC >= 20 && conductorC <= 250)) throw new RangeError(`string ${s.id}: conductorC`);
  const ohmKm = positive(ohmKm20, `string ${s.id}: ohmKm20`) * (1 + copperPerC * (conductorC - 20));
  const ohm = 2 * ohmKm * nonnegative(lengthM, `string ${s.id}: lengthM`) / 1000;
  return atMost(clauses.drop, 100 * ohm * inputCurrent(s.module, 1) / (count * s.module.vmpV), limit);
}

function group(strings: readonly PvString[]) {
  if (!strings.length || strings.some(s => !s.id?.trim())
    || new Set(strings.map(s => s.id)).size !== strings.length) {
    throw new RangeError("Expected strings with unique IDs");
  }
  const byTracker = new Map<number, { s: PvString; count: number }[]>();
  for (const s of strings) {
    validateModule(s.module);
    const count = seriesCount(s);
    const others = byTracker.get(s.tracker);
    if (!others) {
      byTracker.set(s.tracker, [{ s, count }]);
      continue;
    }
    if (others[0]!.count !== count || !sameModule(others[0]!.s.module, s.module)) {
      throw new RangeError(`string ${s.id}: strings in parallel need equal modules and an equal count`);
    }
    others.push({ s, count });
  }
  return [...byTracker].sort(([a], [b]) => a - b);
}

export function checkArray(
  inverter: Inverter, strings: readonly PvString[], cell: CellRange, rules: { maxDropPercent?: number } = {},
) {
  validateCell(cell);
  const rows = [];
  const trackers = [];
  const warnings: (InputWarning | MixedWarning)[] = [];
  for (const [index, members] of group(strings)) {
    const t = trackerAt(inverter, index);
    const { module: m } = members[0]!.s;
    const fault = shortCircuit(m, inverter, t, members.length);
    trackers.push({
      tracker: index, strings: members.map(({ s }) => s.id), inputA: inputCurrent(m, members.length),
      shortCircuit: fault, pass: fault.pass,
    });
    warnings.push(...inputWarnings(m, t, index, members.length), ...mixedWarnings(index, members.map(({ s }) => s)));
    for (const { s, count } of members) {
      const series = seriesChecks(m, inverter, t, cell, count);
      const { reverse, fuse } = overcurrent(s, members.length);
      const cable = { capacity: capacity(s, members.length), drop: drop(s, count, rules.maxDropPercent) };
      const passes = [...Object.values({ ...series, reverse, ...cable }).map(c => c.pass), fuse?.pass ?? true];
      rows.push({ id: s.id, tracker: index, count, ...series, reverse, fuse, ...cable, pass: verdict(passes) });
    }
  }
  return { strings: rows, trackers, warnings, pass: verdict([...rows, ...trackers].map(row => row.pass)) };
}
