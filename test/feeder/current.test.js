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
  assert.deepEqual(codes(run({ L1: 40 }, 1)), ["selectivity", "flexible-conductor"]);
  const three = run({ L1: 40, L2: 10, L3: 0 }, 1);
  assert.deepEqual(codes(three), ["selectivity", "simultaneous-currents", "equal-neutral", "harmonics", "flexible-conductor"]);
  for (const { text } of three.open) assert.ok(text.length > 40 && text.endsWith("."));
  assert.equal(three.pass, true);
});

test("a reactance declared as 0 is named, and it takes 8.7 % off the drop of 35 mm² at pf 0.8", () => {
  const at = xOhmKm => run({ L1: 40 }, 0.8, 50, 35, { xOhmKm });
  assert.deepEqual([at(0), at(0.08)].map(({ open }) => open.some(({ code }) => code === "zero-reactance")), [true, false]);
  assert.equal((100 - 100 * at(0).drop.lostPercent / at(0.08).drop.lostPercent).toFixed(1), "8.7");
});

test("the seven combinations of loaded lines cover every smaller load at the same power factors", () => {
  const random = generator(31);
  let pairs = 0;
  for (let i = 0; i < 300; i++) {
    const amps = names.map(() => 1 + 60 * random());
    const pf = Object.fromEntries(names.map(name => [name, 0.5 + 0.5 * random()]));
    const at = shares => {
      const { drop, ib } = run(Object.fromEntries(names.map((name, k) => [name, amps[k] * shares[k]])), pf, 200, 70);
      return [ib, ...names.map(name => drop.lines[name].volts)];
    };
    const states = [1, 2, 3, 4, 5, 6, 7].map(on => at(names.map((_, k) => on >> k & 1)));
    const most = states[0].map((_, k) => Math.max(...states.map(state => state[k])));
    // Bits 3, 5 and 6 are two lines on, which all together and each alone do not cover.
    if ([2, 4, 5].some(k => Math.max(...states[k].slice(1)) >= Math.max(...most.slice(1)))) pairs++;
    for (let j = 0; j < 20; j++) at(names.map(() => random())).forEach((value, k) => assert.ok(value <= most[k] * (1 + 1e-12)));
  }
  assert.ok(pairs > 0, "two lines on can be the worst");
});

test("a motor without the heater on its line can raise a neighbour's drop above the seven combinations", () => {
  // 20 A at pf 0.6 with 20 A at pf 1 are 32 A active and 16 A lagging: 35.78 A at pf 0.894.
  const [both, pf] = [Math.hypot(32, 16), 32 / Math.hypot(32, 16)];
  const lost = (l1, l3, factor) => run({ L1: l1, L2: 0, L3: l3 }, { L1: 1, L2: 1, L3: factor }, 63).drop.lostPercent;
  const seven = Math.max(lost(40, both, pf), lost(40, 0, 1), lost(0, both, pf));
  assert.ok(lost(40, 20, 0.6) > 1.05 * seven);
});

test("a line without its neighbours loses more, as the answer says", () => {
  const together = run({ L1: 40, L2: 40, L3: 40 }, 1).drop.lines.L1.volts;
  const alone = run({ L1: 40, L2: 0, L3: 0 }, 1).drop.lines.L1.volts;
  assert.ok(Math.abs(alone / together - 2) < 1e-12);
});
