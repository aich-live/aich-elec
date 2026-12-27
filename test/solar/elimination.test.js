// Enumerate small allocations independently of the public layout search.
// An allocation survives until the first failed limit on any occupied tracker.
import assert from "node:assert/strict";
import test from "node:test";
import { stringLayouts } from "../../dist/solar/index.js";

const limits = ["voltage", "system", "windowHigh", "windowLow", "reverse", "shortCircuit"];
const cell = { minC: -25, maxC: 75 };
const trackers = {
  A: { minV: 90, maxV: 500, maxInputA: 18, maxShortCircuitA: 25 },
  B: { minV: 150, maxV: 400, maxInputA: 27, maxShortCircuitA: 50 },
  C: { minV: 90, maxV: 500, maxInputA: 9, maxShortCircuitA: 12 },
  D: { minV: 290, maxV: 340, maxInputA: 9, maxShortCircuitA: 60 },
};

// At the two cell temperatures this panel has 56.25 V cold open circuit and 30 to 50 V at peak power.
// A missing peak-power coefficient only permits eliminating a layout using the 40 V rating.
function firstFailure(panel, inverter, tracker, series, parallel) {
  const unknown = panel.betaVmpPerC === undefined;
  const passes = [
    series * 56.25 <= inverter.dcMaxV,
    series * 56.25 <= panel.maxSystemV,
    series * (unknown ? 40 : 50) <= tracker.maxV,
    series * (unknown ? 40 : 30) >= tracker.minV,
    (parallel - 1) * 12.5 <= panel.seriesFuseA,
    parallel * 10 * (inverter.shortCircuitFactor ?? 1.25) <= tracker.maxShortCircuitA,
  ];
  const index = passes.indexOf(false);
  return index < 0 ? limits.length : index;
}

function enumerate(panel, inverter) {
  const memo = new Map();
  function best(index, left) {
    if (!left) return limits.length;
    if (index === inverter.trackers.length) return -1;
    const key = index + "/" + left;
    if (memo.has(key)) return memo.get(key);
    const tracker = inverter.trackers[index];
    let score = best(index + 1, left);
    for (let series = 1; series <= left; series += 1) {
      for (let parallel = 1; series * parallel <= left; parallel += 1) {
        const failure = firstFailure(panel, inverter, tracker, series, parallel);
        const rest = best(index + 1, left - series * parallel);
        score = Math.max(score, Math.min(failure, rest));
      }
    }
    memo.set(key, score);
    return score;
  }
  return count => limits[best(0, count)] ?? null;
}

function* panels() {
  for (const maxSystemV of [1000, 300]) {
    for (const seriesFuseA of [10, 15, 40]) {
      for (const betaVmpPerC of [undefined, -0.005]) {
        yield {
          maxSystemV, seriesFuseA, betaVmpPerC, currentFactor: 1,
          vocV: 50, vmpV: 40, iscA: 10, impA: 9, betaVocPerC: -0.0025,
        };
      }
    }
  }
}

test("removedBy names the first limit that eliminates every allocation", () => {
  let checked = 0;
  const seen = new Set();
  for (const panel of panels()) {
    for (const shortCircuitFactor of [undefined, 1]) {
      for (const set of ["A", "B", "C", "D", "AA", "AB", "CD", "ABC"]) {
        const inverter = {
          phases: 1, acMaxA: 16, dcMaxV: 562.5, trackers: [...set].map(k => trackers[k]), shortCircuitFactor,
        };
        const expected = enumerate(panel, inverter);
        for (let modules = 1; modules <= 25; modules += 1) {
          const result = stringLayouts(panel, inverter, cell, { modules });
          const reason = expected(modules);
          assert.equal(result.removedBy, reason, JSON.stringify({ panel, inverter, modules }));
          assert.equal(result.layouts.length === 0, reason !== null);
          seen.add(reason);
          checked += 1;
        }
      }
    }
  }
  assert.equal(checked, 4800);
  assert.deepEqual(seen, new Set([null, "windowLow", "reverse", "shortCircuit"]));
});

test("a single module can already exceed each upper voltage bound", () => {
  const [panel] = panels();
  const base = { phases: 1, acMaxA: 16, dcMaxV: 562.5, trackers: [trackers.A] };
  const low = { ...trackers.A, minV: 10, maxV: 25 };
  for (const [reason, mod, inv] of [
    ["voltage", panel, { ...base, dcMaxV: 55 }],
    ["system", { ...panel, maxSystemV: 55 }, base],
    ["windowHigh", panel, { ...base, trackers: [low] }],
  ]) {
    assert.equal(enumerate(mod, inv)(1), reason);
    assert.equal(stringLayouts(mod, inv, cell, { modules: 1 }).removedBy, reason);
  }
});
