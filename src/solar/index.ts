// Entry point of aich-elec/solar: strings on an inverter and the inverter on the board.
// Sizing against yield, batteries and prices stay with the caller.
export type * from "./types.js";
export { checkArray } from "./array.js";
export { vmpCoefficient } from "./coefficient.js";
export { checkConnection } from "./connection.js";
export { stringLayouts } from "./layouts.js";
export type { Layout, Layouts, TrackerStrings } from "./layouts.js";
export type { LimitName } from "./limits.js";
export { stringRange } from "./range.js";
