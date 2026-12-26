// Earth fault loop of feeders in a row, and the 5 s that a distribution circuit has on TN.
import test from "node:test";
import assert from "node:assert/strict";
import { assessFeeder, checkCircuit, iec } from "../../dist/index.js";
import { add, polar, size } from "./nodal.mjs";
import { cable, generator, ohms, u0 } from "./population.mjs";

const rules = { ratings: iec, maxDropPercent: 5, cmin: 0.95 };
const supply = { system: "TN-S", phases: 3, u0, lineVoltage: 400, ze: 0.35, prospectiveA: 6000 };
const breaker = (curve, inA) => ({ curve, inA, breakingA: 10000, letThroughA2s: 30000 });
const run = (feeder, from = { supply, lostPercent: 0 }) => assessFeeder(from,
  { id: "f", phases: 1, amps: { L1: 10 }, pf: 1, ...feeder }, rules);

test("the loop along two boards is never below the complex sum", () => {
  const random = generator(23);
  const between = (low, high) => low + random() * (high - low);
  let highest = 0;
  for (let i = 0; i < 5000; i++) {
    const cables = [0, 1].map(() => cable([10, 16, 25, 35, 50, 70][Math.floor(random() * 6)], between(3, 80)));
    const ze = between(0.02, 0.8);
    // The source impedance at any angle from resistance alone to reactance alone.
    let exact = polar(ze, between(0, Math.PI / 2));
    let from = { supply: { ...supply, ze }, lostPercent: 0 };
    for (const wire of cables) {
      const { r, x } = ohms(wire);
      exact = add(exact, [2 * r, 2 * x]);
      const { to } = run({ cable: wire, device: breaker("B", 32) }, from);
      assert.ok(to.supply.ze >= size(exact) * (1 - 1e-12), `${to.supply.ze} below ${size(exact)}`);
      highest = Math.max(highest, to.supply.ze / size(exact) - 1);
      from = to;
    }
  }
  assert.ok(highest > 0.1 && highest < 0.42, `highest ${highest}`);
});

test("without reactance the loop is that of checkCircuit, and it is the next board's ze", () => {
  const wire = cable(16, 20, { xOhmKm: 0 });
  const circuit = checkCircuit(supply, { id: "f", loads: [{ phase: "L1", amps: 10, pf: 1 }], cable: wire,
    device: breaker("C", 32) }, { ...rules, demand: { f: 1 } });
  const { fault, to } = run({ cable: wire, device: breaker("C", 32) });
  assert.equal(fault.zs, circuit.zs);
  assert.equal(to.supply.ze, circuit.zs);
  assert.deepEqual([fault.seconds, fault.ia, fault.limit, fault.pass], [0.1, 320, 0.95 * u0 / 320, true]);
});

test("a loop too high for 0.1 s is not a failure until the 5 s current is stated", () => {
  // C63 behind 20 m of 16 mm² with Ze 0.35 Ω: 0.405 Ω against 0.347 Ω.
  const feeder = { cable: cable(16, 20), device: breaker("C", 63) };
  const open = run(feeder);
  assert.deepEqual(open.fault.missing, ["feeder.device.trip5sA"]);
  assert.match(open.fault.reason, /5 s/);
  assert.equal(open.pass, null);
  const stated = trip5sA => run({ ...feeder, device: { ...feeder.device, trip5sA } });
  const { fault, pass } = stated(500);
  assert.deepEqual([fault.seconds, fault.ia, fault.limit, fault.pass, pass], [5, 500, 0.95 * u0 / 500, true, true]);
  assert.deepEqual([stated(560).fault.pass, stated(560).pass], [false, false]);
  // The magnetic release acts at 630 A at the latest, so a higher statement does not lower the limit further.
  assert.equal(stated(900).fault.ia, 630);
});

test("the 5 s count only for a cable that withstands the current so long", () => {
  // G53 of the Schneider Electrical Installation Guide: 4 mm² Cu XLPE withstands 327,184 A²s, which is 255.8 A for 5 s.
  const at = (trip5sA, wire = {}) => run({ cable: { ...cable(4, 35), insulation: "XLPE", operatingC: 90, ...wire },
    device: { ...breaker("C", 32), trip5sA } });
  const [good, bad] = [at(255), at(256)];
  assert.deepEqual([good.fault.seconds, good.fault.pass, bad.fault.pass, bad.pass], [5, true, false, false]);
  assert.ok(bad.fault.zs <= bad.fault.limit, "the loop alone would pass");
  assert.match(bad.fault.reason, /^The loop is low enough\. .* too small/);
  // A pass has no reason, nor has a loop that is itself too high.
  const high = at(256, { lengthM: 90 }).fault;
  assert.deepEqual([high.zs > high.limit, high.pass, "reason" in high, "reason" in good.fault], [true, false, false, false]);
  assert.equal(bad.fault.minimumMm2.toFixed(3), "4.003");
  // The declared let-through energy is another matter.
  assert.equal(bad.thermal.pass, true);
  // A thicker line does not help a thin protective conductor.
  assert.equal(at(256, { mm2: 6 }).fault.pass, false);
  const { fault } = at(256, { mm2: 6, cpcMm2: 6, lengthM: 45 });
  assert.deepEqual([fault.seconds, fault.pass], [5, true]);
});

test("a D breaker lets through 11 % more between its 5 s current and the magnetic threshold", () => {
  const at = (curve, trip5sA) => run({ cable: { ...cable(4, 35), insulation: "XLPE", operatingC: 90 },
    device: { ...breaker(curve, 32), trip5sA } }).fault;
  assert.ok(Math.abs((at("D", 250).minimumMm2 / at("C", 250).minimumMm2) ** 2 - 1.11) < 1e-12);
  // 327,184 A²s are 255.8 A for 5 s, and 242.8 A with 11 % more.
  assert.deepEqual([at("C", 250).pass, at("D", 242).pass, at("D", 243).pass], [true, true, false]);
  assert.match(at("D", 243).reason, /too small/);
});

test("a stated 5 s current changes nothing where the magnetic release acts", () => {
  const feeder = { cable: cable(16, 20), device: breaker("B", 63) };
  assert.equal(run(feeder).fault.pass, true);
  assert.deepEqual(run({ ...feeder, device: { ...feeder.device, trip5sA: 300 } }).fault, run(feeder).fault);
});

test("a 5 s current at or below the conventional tripping current is refused", () => {
  // At 1.45 In a breaker may take an hour (IEC 60898-1 Table 7).
  const at = trip5sA => () => run({ cable: cable(16, 20), device: { ...breaker("C", 63), trip5sA } });
  for (const value of [63, 1.45 * 63, 0, -1, NaN, null, "500"]) assert.throws(at(value), RangeError, String(value));
  at(1.46 * 63)();
});

test("a coefficient in mV/A/m leaves the loop open, because it does not give the reactance", () => {
  const { fault, to, drop } = run({ cable: cable(16, 20, { mvPerAmpM: 2.8 }), device: breaker("B", 63) });
  assert.deepEqual(fault.missing, ["feeder.cable.drop.xOhmKm"]);
  assert.equal(drop.pass, true);
  assert.equal("ze" in to.supply, false);
});

test("ABB's 200 m feeder is not protected by its 5 s current", () => {
  // ABB Technical Application Paper 3, page 32: 95 mm² with a 50 mm² conductor for the fault, Ia(5 s) 2,400 A, longest
  // protected run 93 m. The paper takes 0.8 U0, so only the verdicts at both ends compare.
  const at = lengthM => run({ cable: { ...cable(95, lengthM), cpcMm2: 50 },
    device: { ...breaker("D", 160), trip5sA: 2400 } }, { supply: { ...supply, ze: 1e-9 }, lostPercent: 0 }).fault;
  assert.deepEqual([at(200).pass, at(93).pass], [false, true]);
});

test("TT is judged by the residual current, and the electrode goes on to the next board", () => {
  const from = { supply: { system: "TT", phases: 1, u0, lineVoltage: 400, ra: 80, ze: 20, prospectiveA: 3000 },
    lostPercent: 0 };
  const feeder = { cable: cable(16, 20), device: breaker("C", 63) };
  const { fault, to } = run({ ...feeder, rcd: { deltaA: 0.3, type: "S" } }, from);
  assert.deepEqual([fault.volts, fault.pass], [24, true]);
  assert.equal(to.supply.ra, 80);
  assert.equal("ze" in to.supply, false);
  assert.equal(run(feeder, from).fault.pass, false);
});
