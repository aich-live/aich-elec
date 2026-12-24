// Fewest and most modules in series on one tracker.
// `fits` is false when no count is within every limit, so min and max then contradict each other.
// Counting uses the same products and comparisons as checkArray.
import { moduleVolts, trackerAt, validateCell, validateModule } from "./limits.js";
import type { CellRange, Inverter, PvModule } from "./types.js";

function most(limit: number, each: number): number {
  if (!(limit / each < 1e6)) throw new RangeError("modules in series");
  let count = Math.floor(limit / each);
  while (count * each > limit) count -= 1;
  while ((count + 1) * each <= limit) count += 1;
  return count;
}

function fewest(limit: number, each: number): number {
  const above = most(limit, each);
  return above * each >= limit ? above : above + 1;
}

export function stringRange(module: PvModule, inverter: Inverter, tracker: number, cell: CellRange) {
  validateModule(module);
  validateCell(cell);
  const t = trackerAt(inverter, tracker);
  const volts = moduleVolts(module, cell);
  const { vocColdV, vmpHotV, vmpColdV } = volts;
  const maxByVoltage = Math.min(most(inverter.dcMaxV, vocColdV), most(module.maxSystemV, vocColdV));
  const maxByWindow = vmpColdV === null ? null : most(t.maxV, vmpColdV);
  const min = vmpHotV === null ? null : fewest(t.minV, vmpHotV);
  const max = maxByWindow === null ? null : Math.min(maxByVoltage, maxByWindow);
  return {
    ...volts,
    min,
    max,
    fits: maxByVoltage < 1 ? false : min === null || max === null ? null : min <= max,
    maxByVoltage,
    maxByWindow,
  };
}
