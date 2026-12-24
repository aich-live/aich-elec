// Layouts of a roof plane, listed by hand for small cases and compared with checkArray for the rest.
import test from "node:test";
import assert from "node:assert/strict";
import { checkArray, stringLayouts } from "../../dist/solar/index.js";

// Strings of 3 to 10 modules, as in strings.test.js. One string carries 9 A, and 12.5 A in short circuit.
const module = {
  vocV: 50, vmpV: 40, iscA: 10, impA: 9, betaVocPerC: -0.0025, betaVmpPerC: -0.005,
  maxSystemV: 1000, seriesFuseA: 20, currentFactor: 1,
};
const cell = { minC: -25, maxC: 75 };
const single = { minV: 90, maxV: 500, maxInputA: 15, maxShortCircuitA: 20 };
const double = { ...single, maxInputA: 18, maxShortCircuitA: 25 };
const inverter = (...trackers) => ({ phases: 1, acMaxA: 16, dcMaxV: 562.5, trackers });
const text = layouts => layouts.map(l => l.trackers.map(t => `${t.tracker}:${t.series}x${t.strings}`).join(" "));

test("layouts of small planes, by hand", () => {
  const list = (inv, modules, trackers) => text(stringLayouts(module, inv, cell, { modules, trackers }));
  // 13 modules on two equal trackers: 10+3, 9+4, 8+5, 7+6. Each pair is listed once.
  assert.deepEqual(list(inverter(single, single), 13), ["0:10x1 1:3x1", "0:9x1 1:4x1", "0:8x1 1:5x1", "0:7x1 1:6x1"]);
  // 10 modules fit one string first, then two.
  assert.deepEqual(list(inverter(single, single), 10), ["0:10x1", "0:7x1 1:3x1", "0:6x1 1:4x1", "0:5x1 1:5x1"]);
  // 20 modules on one tracker that takes two strings: 2 × 10 only.
  assert.deepEqual(list(inverter(double), 20), ["0:10x2"]);
  assert.deepEqual(list(inverter(single), 20), []);
  // 2 modules are below the window, 21 modules leave one over.
  assert.deepEqual(list(inverter(single, single), 2), []);
  assert.deepEqual(list(inverter(single, single), 21), []);
  assert.deepEqual(list(inverter(single, double), 20, [1]), ["1:10x2"]);
});

test("different trackers keep their own layouts", () => {
  const list = text(stringLayouts(module, inverter(double, single), cell, { modules: 20 }));
  // Two strings: 10x2 or 10+10. Three strings: 2a + b = 20 with 5 ≤ a ≤ 8.
  assert.deepEqual(list, ["0:10x2", "0:10x1 1:10x1", "0:8x2 1:4x1", "0:7x2 1:6x1", "0:6x2 1:8x1", "0:5x2 1:10x1"]);
});

test("layouts above the input current are listed last and say so", () => {
  // 20 modules as 2 × 10 on tracker 0: 18 A above its 15 A input. 25 A in short circuit is within 25 A.
  const inv = inverter({ ...double, maxInputA: 15 }, single);
  const layouts = stringLayouts(module, inv, cell, { modules: 20 });
  assert.deepEqual(text(layouts), ["0:10x1 1:10x1", "0:10x2", "0:8x2 1:4x1", "0:7x2 1:6x1", "0:6x2 1:8x1", "0:5x2 1:10x1"]);
  assert.deepEqual(layouts.map(l => l.warnings.map(w => [w.tracker, w.value, w.limit])),
    [[], ...Array.from({ length: 5 }, () => [[0, 18, 15]])]);
  assert.ok(layouts.every(l => l.pass === true));
  // The short-circuit limit still removes them.
  const strict = inverter({ ...double, maxInputA: 15, maxShortCircuitA: 24.9 }, single);
  assert.deepEqual(text(stringLayouts(module, strict, cell, { modules: 20 })), ["0:10x1 1:10x1"]);
});

test("every layout passes checkArray and every other split fails it", () => {
  // Two strings on tracker 0 are above its input current, one is not.
  const inv = inverter({ ...double, maxInputA: 15 }, single);
  const check = (a, n, b) => {
    const strings = [
      ...Array.from({ length: n }, (_, i) => ({ id: `a${i}`, tracker: 0, count: a })),
      ...(b ? [{ id: "b", tracker: 1, count: b }] : []),
    ].map(({ id, tracker, count }) => ({ id, tracker, module, parts: [{ count, plane: "p", shading: "open" }] }));
    // Cable is not declared, so a sound array is null and an unsound one false.
    return checkArray(inv, strings, cell);
  };
  for (let modules = 3; modules <= 32; modules += 1) {
    const layouts = stringLayouts(module, inv, cell, { modules, trackers: [0, 1] });
    const listed = new Map(text(layouts).map((name, i) => [name, layouts[i].warnings]));
    for (let a = 1; a <= 12; a += 1) {
      for (let n = 1; n <= 3; n += 1) {
        const b = modules - a * n;
        if (b < 0) continue;
        const name = `0:${a}x${n}${b ? ` 1:${b}x1` : ""}`;
        const { pass, warnings } = check(a, n, b);
        assert.equal(listed.has(name), pass !== false, `${modules}: ${name}`);
        if (listed.has(name)) assert.deepEqual(listed.get(name), warnings);
      }
    }
  }
});

test("a layout without a Vmpp coefficient is listed as unassessed", () => {
  const bare = { ...module, betaVmpPerC: undefined };
  const layouts = stringLayouts(bare, inverter(single, single), cell, { modules: 13 });
  assert.ok(layouts.length && layouts.every(l => l.pass === null));
  assert.ok(stringLayouts(module, inverter(single, single), cell, { modules: 13 }).every(l => l.pass === true));
  // 2 × 40 V is below 90 V at 25 °C already, so no string of two is listed.
  assert.ok(layouts.every(l => l.trackers.every(t => t.series >= 3)));
});

test("refused planes", () => {
  const list = plane => stringLayouts(module, inverter(single, single), cell, plane);
  assert.throws(() => list({ modules: 0 }), /modules/);
  assert.throws(() => list({ modules: 1.5 }), /modules/);
  assert.throws(() => list({ modules: 10, trackers: [2] }), /tracker 2/);
  assert.throws(() => list({ modules: 10, trackers: [0, 0] }), /trackers/);
  assert.throws(() => list({ modules: 10, trackers: [] }), /trackers/);
});
