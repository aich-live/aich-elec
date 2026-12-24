// Which limit leaves a roof plane without any layout.
import { layoutLimits, limitNames } from "./limits.js";
import type { LimitName } from "./limits.js";
import type { CellRange, Inverter, PvModule, Tracker } from "./types.js";

// Module counts that one tracker can take under the named limits.
function sizes(m: PvModule, inverter: Inverter, t: Tracker, cell: CellRange, modules: number, names: readonly LimitName[]) {
  const found = new Set<number>([0]);
  for (let series = 1; series <= modules; series += 1) {
    const limits = layoutLimits(m, inverter, t, cell, series);
    for (let strings = 1; series * strings <= modules; strings += 1) {
      const passes = limits(strings);
      if (names.every(name => passes[name] !== false)) found.add(series * strings);
    }
  }
  return found;
}

// The limits are added in the order of limitNames. The first one that leaves no layout is returned.
export function removedBy(
  m: PvModule, inverter: Inverter, trackers: readonly Tracker[], cell: CellRange, modules: number,
): LimitName | null {
  const possible = (names: readonly LimitName[]) => trackers.reduce((totals, t) => {
    const own = [...sizes(m, inverter, t, cell, modules, names)];
    return new Set([...totals].flatMap(total => own.map(size => total + size)).filter(total => total <= modules));
  }, new Set([0])).has(modules);
  return limitNames.find((_, i) => !possible(limitNames.slice(0, i + 1))) ?? null;
}
