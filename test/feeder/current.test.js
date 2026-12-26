// Neutral current and the current a cable is judged by.
import test from "node:test";
import assert from "node:assert/strict";
import { assessFeeder, iec } from "../../dist/index.js";
import { add, axes, polar, size } from "./nodal.mjs";
import { cable, generator, names, u0 } from "./population.mjs";

const supply = { system: "TN-S", phases: 3, u0, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, maxDropPercent: 5, cmin: 0.95 };
const run = (amps, pf, inA = 50, mm2 = 16, drop) => assessFeeder({ supply, lostPercent: 0 }, { id: "f", amps, pf,
  cable: cable(mm2, 10, drop), device: { curve: "B", inA, breakingA: 10000, letThroughA2s: 30000 } }, rules);

test("the neutral can carry more than the fullest line, and the cable is judged by it", () => {
  // 40 A at pf 0.8 on L1 and 40 A at pf 1 on L2 are 83.13° apart: 2 × 40 × cos 41.565° = 59.86 A.
  const { ib, neutralA, capacity, pass } = run({ L1: 40, L2: 40, L3: 0 }, { L1: 0.8, L2: 1, L3: 1 });
  assert.equal(neutralA.toFixed(2), "59.86");
  assert.equal(ib, neutralA);
  assert.deepEqual([capacity.pass, pass], [false, false]);
  assert.equal(run({ L1: 40, L2: 40, L3: 0 }, { L1: 0.8, L2: 1, L3: 1 }, 63).capacity.pass, true);
});

test("the neutral is the sum of the lines' currents, whichever line is which", () => {
  const random = generator(5);
  for (let i = 0; i < 2000; i++) {
    const amps = names.map(() => random() < 0.2 ? 0 : 1 + 60 * random());
    if (!amps.some(Boolean)) continue;
    const pf = names.map(() => 0.1 + 0.9 * random());
    const exact = size(amps.map((value, k) => polar(value, axes[k] - Math.acos(pf[k]))).reduce(add));
    const named = values => Object.fromEntries(names.map((name, k) => [name, values[k]]));
    const { ib, neutralA } = run(named(amps), named(pf), 100, 50);
    assert.ok(Math.abs(neutralA - exact) < 1e-9, `${neutralA} ${exact}`);
    assert.equal(ib, Math.max(...amps, neutralA));
  }
});

test("a one-phase cable is rated with two loaded conductors and a three-phase one with three", () => {
  // Schneider Electrical Installation Guide 2018, table G21: 16 mm² Cu PVC, method C, columns 8 and 6.
  assert.equal(run({ L1: 40 }, 1).capacity.it, 85);
  assert.equal(run({ L1: 40, L2: 0, L3: 0 }, 1).capacity.it, 73);
});

test("the answer names what it leaves open", () => {
  const codes = result => result.open.map(({ code }) => code);
  assert.deepEqual(codes(run({ L1: 40 }, 1)), ["selectivity"]);
  const three = run({ L1: 40, L2: 10, L3: 0 }, 1);
  assert.deepEqual(codes(three), ["selectivity", "simultaneous-currents", "equal-neutral", "harmonics"]);
  for (const { text } of three.open) assert.ok(text.length > 40 && text.endsWith("."));
  assert.equal(three.pass, true);
});

test("a reactance declared as 0 is named, and it takes 8.7 % off the drop of 35 mm² at pf 0.8", () => {
  const at = xOhmKm => run({ L1: 40 }, 0.8, 50, 35, { xOhmKm });
  assert.deepEqual([at(0), at(0.08)].map(({ open }) => open.some(({ code }) => code === "zero-reactance")), [true, false]);
  assert.equal((100 - 100 * at(0).drop.lostPercent / at(0.08).drop.lostPercent).toFixed(1), "8.7");
});

test("a line without its neighbours loses more, as the answer says", () => {
  const together = run({ L1: 40, L2: 40, L3: 40 }, 1).drop.lines.L1.volts;
  const alone = run({ L1: 40, L2: 0, L3: 0 }, 1).drop.lines.L1.volts;
  assert.ok(Math.abs(alone / together - 2) < 1e-12);
});
