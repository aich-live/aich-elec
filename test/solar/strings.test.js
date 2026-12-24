// Both sides of every DC limit, computed by hand. Values are synthetic and chosen for exact arithmetic.
// Cold cell -25 °C and hot cell 75 °C are both 50 °C away from 25 °C.
import test from "node:test";
import assert from "node:assert/strict";
import { checkArray, stringRange } from "../../dist/solar/index.js";

// Voc cold = 50 × (1 + 0.0025 × 50) = 50 × 1.125 = 56.25 V.
// Vmpp hot = 40 × (1 - 0.005 × 50) = 30 V. Vmpp cold = 40 × (1 + 0.005 × 50) = 50 V.
// Design current = 1.25 × 10 = 12.5 A.
const module = {
  vocV: 50, vmpV: 40, iscA: 10, impA: 9, betaVocPerC: -0.0025, betaVmpPerC: -0.005,
  maxSystemV: 1000, seriesFuseA: 25, currentFactor: 1,
};
const cell = { minC: -25, maxC: 75 };
const tracker = { minV: 90, maxV: 500, maxInputA: 27, maxShortCircuitA: 37.5 };
const inverter = { phases: 1, acMaxA: 16, dcMaxV: 562.5, trackers: [tracker, tracker] };
const parts = [{ count: 10, plane: "south", shading: "open" }];
const string = { id: "a", module, parts, tracker: 0 };
const withTracker = changes => ({ ...inverter, trackers: [{ ...tracker, ...changes }] });
const array = (strings, inv = inverter, rules = undefined) => checkArray(inv, strings, cell, rules);
const parallel = (n, changes = {}) => Array.from({ length: n }, (_, i) => ({ ...string, id: `s${i}`, ...changes }));

test("range: DC limit, system voltage and both ends of the window", () => {
  const range = (m = {}, inv = {}, t = {}) =>
    stringRange({ ...module, ...m }, { ...inverter, ...inv, trackers: [{ ...tracker, ...t }] }, 0, cell);
  // 10 × 56.25 = 562.5 V. 10 × 50 = 500 V. 3 × 30 = 90 V.
  assert.deepEqual(range(), {
    vocColdV: 56.25, vmpHotV: 30, vmpColdV: 50, min: 3, max: 10, fits: true, maxByVoltage: 10, maxByWindow: 10,
  });
  assert.equal(range({}, { dcMaxV: 562.4 }).max, 9);
  assert.equal(range({ maxSystemV: 562.5 }).max, 10);
  assert.equal(range({ maxSystemV: 562.4 }).max, 9);
  const window = range({}, {}, { maxV: 499.9 });
  assert.deepEqual([window.max, window.maxByVoltage, window.maxByWindow], [9, 10, 9]);
  assert.equal(range({}, {}, { minV: 90.1 }).min, 4);
  // One module already exceeds a 50 V input, so no string fits.
  assert.equal(range({}, { dcMaxV: 50 }).maxByVoltage, 0);
});

test("range: no Vmpp coefficient leaves the window unassessed and keeps the voltage limit", () => {
  const { betaVmpPerC, ...bare } = module;
  assert.equal(betaVmpPerC, -0.005);
  assert.deepEqual(stringRange(bare, inverter, 0, cell), {
    vocColdV: 56.25, vmpHotV: null, vmpColdV: null, min: null, max: null, fits: null, maxByVoltage: 10, maxByWindow: null,
  });
});

test("array: series limits agree with the range on both sides", () => {
  const at = (count, inv) => array([{ ...string, parts: [{ ...parts[0], count }] }], inv).strings[0];
  assert.deepEqual(at(10).voltage, { clause: "SMA DC-PL-en-11 3.2.2.1", value: 562.5, limit: 562.5, pass: true });
  // 11 × 56.25 = 618.75 V and 11 × 50 = 550 V.
  assert.equal(at(11).voltage.value, 618.75);
  assert.equal(at(11).voltage.pass, false);
  assert.equal(at(11).windowHigh.value, 550);
  assert.equal(at(11).windowHigh.pass, false);
  assert.equal(at(3).windowLow.pass, true);
  assert.equal(at(2).windowLow.value, 60);
  assert.equal(at(2).windowLow.pass, false);
  const low = { ...module, maxSystemV: 562.4 };
  assert.equal(array([{ ...string, module: low }]).strings[0].system.pass, false);
});

test("array: Vmpp at 25 °C proves a window failure without the coefficient, never a pass", () => {
  const bare = { ...module, betaVmpPerC: undefined };
  const row = (count, inv) => array([{ ...string, module: bare, parts: [{ ...parts[0], count }] }], inv).strings[0];
  // 2 × 40 = 80 V is below 90 V before the cell warms. 3 × 40 = 120 V may fall below it or not.
  assert.deepEqual([row(2).windowLow.value, row(2).windowLow.pass], [80, false]);
  assert.deepEqual([row(3).windowLow.value, row(3).windowLow.pass], [null, null]);
  // 10 × 40 = 400 V is above 399 V before the cell cools.
  assert.deepEqual([row(10, withTracker({ maxV: 399 })).windowHigh.pass, row(10).windowHigh.pass], [false, null]);
  assert.equal(row(10).pass, null);
});

test("array: input current and short-circuit current of a tracker", () => {
  // 3 strings: 3 × 9 = 27 A, 3 × 12.5 = 37.5 A.
  const at = changes => array(parallel(3), withTracker(changes)).trackers[0];
  assert.deepEqual([at({}).inputA, at({}).shortCircuit.value, at({}).pass], [27, 37.5, true]);
  assert.equal(at({ maxShortCircuitA: 37.4 }).shortCircuit.pass, false);
  // A bifacial factor of 1.1 gives 3 × 13.75 = 41.25 A.
  const bifacial = array(parallel(3, { module: { ...module, currentFactor: 1.1 } })).trackers[0];
  assert.ok(Math.abs(bifacial.shortCircuit.value - 41.25) < 1e-9);
  assert.equal(bifacial.pass, false);
});

test("array: input current above the tracker's limit is a warning and does not fail", () => {
  const at = maxInputA => array(parallel(3), withTracker({ maxInputA }));
  assert.deepEqual(at(27).warnings, []);
  const above = at(26.9);
  assert.deepEqual(above.warnings.map(({ tracker, value, limit }) => [tracker, value, limit]), [[0, 27, 26.9]]);
  assert.equal(above.trackers[0].pass, true);
  assert.equal(above.pass, at(27).pass);
});

test("array: the input current includes the current factor", () => {
  // 3 × 9 × 1.1 = 29.7 A.
  const at = maxInputA => array(parallel(3, { module: { ...module, currentFactor: 1.1 } }), withTracker({ maxInputA }));
  assert.ok(Math.abs(at(29).trackers[0].inputA - 29.7) < 1e-9);
  assert.deepEqual([at(29).warnings.length, at(29.8).warnings.length], [1, 0]);
});

test("array: parallel strings on different planes or in different shading are a warning", () => {
  const pair = second => array([string, { ...string, id: "b", parts: [{ ...parts[0], ...second }] }]);
  assert.deepEqual(pair({}).warnings, []);
  const planes = pair({ plane: "west" });
  assert.deepEqual(planes.warnings.map(({ kind, tracker, planes: p }) => [kind, tracker, p.length]), [["mixed strings", 0, 2]]);
  assert.equal(planes.pass, pair({}).pass);
  assert.deepEqual(pair({ shading: "tree" }).warnings[0].shadings.length, 2);
  // On trackers of their own there is nothing to mix.
  const own = array([string, { ...string, id: "b", tracker: 1, parts: [{ ...parts[0], plane: "west" }] }]);
  assert.deepEqual(own.warnings, []);
});

test("array: the short-circuit factor is an input of the inverter", () => {
  // GoodWe SA-B-20230508-001 2.2.2 connects one string of 18.26 A to the 22.5 A input of its SDT-G2.
  // 1.25 × 18.26 = 22.825 A is above it, 18.26 A is not.
  const large = { ...module, iscA: 18.26, impA: 17.21 };
  const one = factor => array([{ ...string, module: large }], {
    ...withTracker({ maxInputA: 18, maxShortCircuitA: 22.5 }), ...(factor && { shortCircuitFactor: factor }),
  }).trackers[0].shortCircuit;
  assert.deepEqual([one().pass, one(1.25).pass, one(1).pass, one(1).value], [false, false, true, 18.26]);
  assert.match(one().clause, /AS\/NZS 5033/);
  assert.match(one(1).clause, /declared by the caller/);
  assert.throws(() => one(0.9), /shortCircuitFactor/);
  assert.throws(() => one(Infinity), /shortCircuitFactor/);
});

test("array: a fuse carries the design current of a bifacial module", () => {
  // Isc 10 A, factor 1.25: 1.25 × 1.25 × 10 = 15.625 A is above 1.5 × 10 A. At factor 1.2 both are 15 A.
  const fuse = (currentFactor, fuseA) =>
    array(parallel(3, { module: { ...module, currentFactor }, fuseA })).strings[0].fuse;
  assert.deepEqual([fuse(1.25, 15.6).pass, fuse(1.25, 15.7).pass, fuse(1.25, 16).min], [false, true, 15.625]);
  assert.match(fuse(1.25, 16).clause, /CSI Solar/);
  assert.equal(fuse(1.1, 16).min, 15);
  assert.match(fuse(1.1, 16).clause, /60364-7-712/);
});

test("range: no count fits when the least is above the most", () => {
  const range = (changes, m = {}) => stringRange({ ...module, ...m }, withTracker(changes), 0, cell);
  assert.equal(range({}).fits, true);
  // Hot 30 V, cold 50 V: 11 modules reach 310 V, 6 stay below 340 V.
  const none = range({ minV: 310, maxV: 340 });
  assert.deepEqual([none.min, none.max, none.fits], [11, 6, false]);
  assert.equal(range({}, { betaVmpPerC: undefined }).fits, null);
  // One module above the system voltage does not fit, with or without the coefficient.
  assert.equal(range({}, { betaVmpPerC: undefined, maxSystemV: 50 }).fits, false);
});

test("array: reverse current decides whether parallel strings need fuses", () => {
  const rows = (n, m = {}, fuseA) =>
    array(parallel(n, { module: { ...module, ...m }, ...(fuseA && { fuseA }) })).strings[0];
  // One string: 0 A. Two: 12.5 A. Three: 2 × 12.5 = 25 A against the module's 25 A.
  assert.deepEqual([1, 2, 3].map(n => rows(n).reverse.value), [0, 12.5, 25]);
  assert.equal(rows(3).reverse.pass, true);
  assert.equal(rows(3, { seriesFuseA: 24.9 }).reverse.pass, false);
  // A fuse above 1.5 × 10 = 15 A and below 2.4 × 10 = 24 A, at most the module's series fuse rating.
  assert.deepEqual([15, 16, 23, 24].map(a => rows(3, {}, a).fuse.pass), [false, true, true, false]);
  assert.equal(rows(3, { seriesFuseA: 20 }, 20).reverse.pass, true);
  assert.equal(rows(3, { seriesFuseA: 19 }, 20).reverse.pass, false);
  assert.equal(rows(3).fuse, null);
});

test("array: cable capacity uses the maker's rating and stays null without it", () => {
  const cable = { ohmKm20: 5, lengthM: 20, conductorC: 20 };
  const rows = (n, ratedA, fuseA) => array(parallel(n, {
    cable: { ...cable, ...(ratedA && { ratedA }) }, ...(fuseA && { fuseA }),
  })).strings[0].capacity;
  // Alone 12.5 A. Unfused of three 25 A. Fused at 20 A, the fuse rating.
  assert.deepEqual([rows(1, 12.5).pass, rows(1, 12.4).pass], [true, false]);
  assert.deepEqual([rows(3, 25).pass, rows(3, 24.9).pass], [true, false]);
  assert.deepEqual([rows(3, 20, 20).pass, rows(3, 19.9, 20).pass], [true, false]);
  assert.deepEqual([rows(1).value, rows(1).limit, rows(1).pass], [12.5, null, null]);
  assert.equal(array([string]).strings[0].capacity.pass, null);
});

test("array: voltage drop of both conductors at the operating temperature", () => {
  const drop = (cable, maxDropPercent) =>
    array([{ ...string, cable: { ohmKm20: 5, lengthM: 20, conductorC: 20, ...cable } }], inverter,
      { maxDropPercent }).strings[0].drop;
  // R = 2 × 5 Ω/km × 0.020 km = 0.2 Ω. 0.2 × 9 = 1.8 V. String Vmpp = 10 × 40 = 400 V. 1.8 / 400 = 0.45%.
  assert.ok(Math.abs(drop({}).value - 0.45) < 1e-12);
  assert.deepEqual([drop({}, 0.46).pass, drop({}, 0.44).pass, drop({}).pass], [true, false, null]);
  // At 90 °C: 0.45 × (1 + 0.00393 × 70) = 0.45 × 1.2751 = 0.573795%.
  assert.ok(Math.abs(drop({ conductorC: 90 }).value - 0.573795) < 1e-12);
  assert.equal(array([string], inverter, { maxDropPercent: 1 }).strings[0].drop.pass, null);
  // A current factor of 1.2 raises the current to 10.8 A: 0.2 × 10.8 = 2.16 V, 0.54%.
  const bifacial = array([{ ...string, module: { ...module, currentFactor: 1.2 },
    cable: { ohmKm20: 5, lengthM: 20, conductorC: 20 } }], inverter, { maxDropPercent: 0.5 }).strings[0].drop;
  assert.ok(Math.abs(bifacial.value - 0.54) < 1e-12);
  assert.equal(bifacial.pass, false);
});

test("array: a whole array passes only when nothing is missing", () => {
  const cable = { ohmKm20: 5, lengthM: 20, conductorC: 20, ratedA: 30 };
  assert.equal(array([{ ...string, cable }], inverter, { maxDropPercent: 1 }).pass, true);
  assert.equal(array([{ ...string, cable }]).pass, null);
  const failing = { ...string, id: "b", tracker: 1, parts: [{ ...parts[0], count: 2 }] };
  assert.equal(array([{ ...string, cable }, failing]).pass, false);
});

test("array: refused strings name the string and the reason", () => {
  const mixed = extra => [{ ...string, parts: [{ count: 5, plane: "south", shading: "open" }, extra] }];
  assert.throws(() => array(mixed({ count: 5, plane: "west", shading: "open" })), /string a: mixed planes/);
  assert.throws(() => array(mixed({ count: 5, plane: "south", shading: "tree" })), /string a: mixed shading/);
  assert.equal(array(mixed({ count: 5, plane: "south", shading: "open" })).strings[0].count, 10);
  const short = { ...string, id: "b", parts: [{ ...parts[0], count: 9 }] };
  assert.throws(() => array([string, short]), /string b: strings in parallel/);
  const other = { ...string, id: "b", module: { ...module, vocV: 49 } };
  assert.throws(() => array([string, other]), /string b: strings in parallel/);
  assert.throws(() => array([string, string]), /unique IDs/);
  assert.throws(() => array([]), /unique IDs/);
  assert.throws(() => array([{ ...string, tracker: 2 }]), /tracker 2/);
  assert.throws(() => array([{ ...string, parts: [] }]), /no modules/);
  assert.throws(() => array([{ ...string, parts: [{ ...parts[0], shading: "" }] }]), /missing plane or shading/);
});

test("inputs in the wrong unit are refused", () => {
  const range = m => stringRange({ ...module, ...m }, inverter, 0, cell);
  // -0.25 is a sheet's %/°C entered as a fraction, -0.125 V/°C is another common form.
  for (const betaVocPerC of [-0.25, -0.125, 0, 0.0025, NaN]) {
    assert.throws(() => range({ betaVocPerC }), /betaVocPerC/);
  }
  assert.throws(() => range({ betaVmpPerC: -0.35 }), /betaVmpPerC/);
  assert.throws(() => range({ vmpV: 50 }), /vmpV/);
  assert.throws(() => range({ impA: 10 }), /impA/);
  assert.throws(() => range({ currentFactor: undefined }), /currentFactor/);
  assert.throws(() => stringRange(module, inverter, 0, { minC: 10, maxC: 0 }), /cell temperatures/);
  assert.throws(() => stringRange(module, withTracker({ minV: 600 }), 0, cell), /minV/);
});
