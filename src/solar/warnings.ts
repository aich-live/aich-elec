// Conditions that lose energy and break no limit. They never enter a verdict.
import { clauses, inputCurrent } from "./limits.js";
import type { InputWarning, MixedWarning, PvModule, PvString, Tracker } from "./types.js";

export function inputWarnings(m: PvModule, t: Tracker, tracker: number, strings: number): InputWarning[] {
  const value = inputCurrent(m, strings);
  if (value <= t.maxInputA) return [];
  return [{ kind: "input current", tracker, clause: clauses.current, value, limit: t.maxInputA }];
}

// Each string has one plane and one shading class, so its first part stands for it.
export function mixedWarnings(tracker: number, strings: readonly PvString[]): MixedWarning[] {
  const of = (key: "plane" | "shading") => [...new Set(strings.map(s => s.parts[0]![key]))];
  const [planes, shadings] = [of("plane"), of("shading")];
  if (planes.length === 1 && shadings.length === 1) return [];
  return [{ kind: "mixed strings", tracker, clause: clauses.mixed, planes, shadings }];
}
