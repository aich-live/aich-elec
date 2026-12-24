// String layouts that place every module of one roof plane on an inverter without string fuses.
// Order: layouts without a warning, then fewest strings, then the longest strings on the lowest tracker.
import { counted, layoutLimits, trackerAt, validateCell, validateModule, verdict } from "./limits.js";
import type { LimitName } from "./limits.js";
import { removedBy } from "./removed.js";
import type { CellRange, InputWarning, Inverter, PvModule, Tracker } from "./types.js";
import { inputWarnings } from "./warnings.js";

export interface TrackerStrings {
  tracker: number;
  series: number;
  strings: number;
}

export interface Layout {
  trackers: readonly TrackerStrings[];
  // Null when the module has no Vmpp coefficient: nothing is known to fail, but the window is not assessed.
  pass: true | null;
  // Trackers whose strings carry more than the input takes. The layout is safe and loses energy.
  warnings: readonly InputWarning[];
}

export interface Layouts {
  layouts: readonly Layout[];
  // Null when there is a layout. Otherwise the limit that removed the last one. The limits are applied in this
  // order: voltage, system, windowHigh, windowLow, reverse, shortCircuit.
  removedBy: LimitName | null;
}

type Option = { series: number; strings: number; pass: true | null };
const largestList = 10000;

function options(m: PvModule, inverter: Inverter, t: Tracker, cell: CellRange, modules: number): Option[] {
  const found: Option[] = [];
  for (let series = modules; series >= 1; series -= 1) {
    const limits = layoutLimits(m, inverter, t, cell, series);
    for (let strings = 1; series * strings <= modules; strings += 1) {
      const pass = verdict(Object.values(limits(strings)));
      if (pass === false) break;
      found.push({ series, strings, pass });
    }
  }
  return found;
}

const equalTrackers = (a: Tracker, b: Tracker) => a.minV === b.minV && a.maxV === b.maxV
  && a.maxInputA === b.maxInputA && a.maxShortCircuitA === b.maxShortCircuitA;

const total = (layout: Layout) => layout.trackers.reduce((sum, t) => sum + t.strings, 0);

function compare(a: Layout, b: Layout): number {
  const first = Number(a.warnings.length > 0) - Number(b.warnings.length > 0) || total(a) - total(b);
  if (first) return first;
  for (let i = 0; i < Math.min(a.trackers.length, b.trackers.length); i += 1) {
    const x = a.trackers[i]!;
    const y = b.trackers[i]!;
    const difference = x.tracker - y.tracker || y.series - x.series || y.strings - x.strings;
    if (difference) return difference;
  }
  return a.trackers.length - b.trackers.length;
}

interface Slot {
  tracker: number;
  values: Tracker;
  choices: readonly Option[];
  // Most modules this tracker and the ones after it can take.
  reach: number;
  // Position of the closest earlier tracker with the same values, or -1.
  twin: number;
}

function slotsOf(m: PvModule, inverter: Inverter, cell: CellRange, modules: number, indices: readonly number[]) {
  const trackers = indices.map(index => trackerAt(inverter, index));
  const slots = trackers.map((t, depth): Slot => ({
    tracker: indices[depth]!,
    values: t,
    choices: options(m, inverter, t, cell, modules),
    reach: 0,
    twin: trackers.slice(0, depth).map(other => equalTrackers(other, t)).lastIndexOf(true),
  }));
  slots.reduceRight((after, slot) => {
    slot.reach = after + Math.max(0, ...slot.choices.map(o => o.series * o.strings));
    return slot.reach;
  }, 0);
  return slots;
}

function toLayout(m: PvModule, slots: readonly Slot[], picked: readonly number[]): Layout {
  const used = slots.flatMap(({ tracker, values, choices }, depth) => {
    const option = choices[picked[depth]!];
    return option ? [{ tracker, values, option }] : [];
  });
  return {
    trackers: used.map(({ tracker, option: { series, strings } }) => ({ tracker, series, strings })),
    pass: used.some(({ option }) => option.pass === null) ? null : true,
    warnings: used.flatMap(({ tracker, values, option }) => inputWarnings(m, values, tracker, option.strings)),
  };
}

export function stringLayouts(
  module: PvModule, inverter: Inverter, cell: CellRange, plane: { modules: number; trackers?: readonly number[] },
): Layouts {
  validateModule(module);
  validateCell(cell);
  const modules = counted(plane.modules, "modules");
  const indices = [...(plane.trackers ?? inverter.trackers.keys())].sort((a, b) => a - b);
  if (!indices.length || new Set(indices).size !== indices.length) throw new RangeError("trackers");
  const slots = slotsOf(module, inverter, cell, modules, indices);
  const layouts: Layout[] = [];
  const picked: number[] = [];
  const place = (depth: number, left: number) => {
    const slot = slots[depth];
    if (!slot) {
      if (left === 0) layouts.push(toLayout(module, slots, picked));
      if (layouts.length > largestList) throw new RangeError("Too many layouts: name fewer trackers");
      return;
    }
    if (left > slot.reach) return;
    // Equal trackers take choices in order, so a swap of two of them is listed once.
    // The position after the last choice leaves the tracker empty.
    for (let i = slot.twin < 0 ? 0 : picked[slot.twin]!; i <= slot.choices.length; i += 1) {
      const option = slot.choices[i];
      const used = option ? option.series * option.strings : 0;
      if (used > left) continue;
      picked[depth] = i;
      place(depth + 1, left - used);
    }
  };
  place(0, modules);
  const trackers = slots.map(({ values }) => values);
  return {
    layouts: layouts.sort(compare),
    removedBy: layouts.length ? null : removedBy(module, inverter, trackers, cell, modules),
  };
}
