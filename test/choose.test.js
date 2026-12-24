// Choose sizes over a synthetic grid and check them against an exhaustive search.
// Offers and let-through energies are synthetic. G53 and G69 values are from the Schneider guide.
import test from "node:test";
import assert from "node:assert/strict";
import { checkCircuit, chooseCircuit, iec } from "../dist/index.js";

const supply = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 5000 };
const rules = { ratings: iec, demand: { a: 1 }, maxDropPercent: 3, cmin: 0.95 };
const areas = [1.5, 2.5, 4, 6, 10, 16, 25, 35];
const size = (mm2, xOhmKm = 0.08) => ({ mm2, cpcMm2: mm2, drop: { xOhmKm } });
const device = inA => ({ curve: "B", inA, breakingA: 6000, letThroughA2s: 13225 });
const offer = { devices: [6, 10, 16, 20, 25, 32, 40, 63].map(device), sizes: areas.map(mm2 => size(mm2)) };
const wire = { material: "Cu", insulation: "PVC", method: "B1", lengthM: 20, grouping: 1, ambientC: 30,
  operatingC: 70 };
const draft = (watts, changes = {}, phase = "L1") => ({ id: "a", loads: [{ phase, watts, pf: 0.9 }],
  cable: { ...wire, ...changes } });
const trial = ({ circuit: _, cable: { mm2, cpcMm2 }, device: { inA, curve }, ...row }) =>
  ({ inA, curve, mm2, cpcMm2, failed: failures(row) });
const failures = row => ["capacity", "drop", "fault", "thermal", "breaking"].filter(name => !row[name].pass);

test("a choice passes, is the first pair that does, and the next smaller size fails", () => {
  const seen = { minimum: 0, smaller: 0 };
  for (const watts of [100, 1500, 3000, 5000, 7000, 10000]) {
    for (const lengthM of [3, 30, 80]) {
      for (const grouping of [1, 3, 9]) {
        for (const phase of ["L1", "ABC"]) {
          const input = draft(watts, { lengthM, grouping }, phase);
          const choice = chooseCircuit(supply, input, offer, rules);
          const pairs = offer.devices.flatMap(d => offer.sizes.map(s => checkCircuit(supply,
            { ...input, device: d, cable: { ...input.cable, ...s } }, rules)));
          const first = pairs.find(row => row.pass);
          if (!first) {
            assert.equal(choice.status, "no size");
            continue;
          }
          assert.equal(choice.status, "chosen");
          assert.deepEqual(choice.row, first);
          assert.deepEqual(choice.row, checkCircuit(supply, choice.circuit, rules));
          const { mm2 } = choice.circuit.cable;
          const before = pairs.find(row => row.inA === first.inA && row.cable.mm2 === areas[areas.indexOf(mm2) - 1]);
          assert.deepEqual(choice.smaller, before ? trial(before) : null);
          if (before) assert.ok(choice.smaller.failed.length);
          seen[before ? "smaller" : "minimum"]++;
        }
      }
    }
  }
  assert.ok(seen.minimum > 5 && seen.smaller > 40, JSON.stringify(seen));
});

test("a harder run never gives a smaller size", () => {
  const area = (watts, changes) => {
    const choice = chooseCircuit(supply, draft(watts, changes), { ...offer, devices: [device(32)] }, rules);
    return choice.status === "chosen" ? choice.circuit.cable.mm2 : Infinity;
  };
  const series = { lengthM: [1, 10, 25, 50, 100, 200], ambientC: [30, 35, 40], grouping: [1, 2, 3, 5, 9, 20] };
  for (const watts of [2000, 4500, 6500]) {
    for (const [name, values] of Object.entries(series)) {
      const sizes = values.map(value => area(watts, { [name]: value }));
      assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b), name);
    }
  }
});

test("a larger device is used when the smaller one fails on its own data", () => {
  const devices = [device(20), { ...device(16), breakingA: 3000 }];
  const choice = chooseCircuit(supply, draft(2300), { ...offer, devices }, rules);
  assert.equal(choice.circuit.device.inA, 20);
  assert.deepEqual(choice.smaller, { inA: 20, curve: "B", mm2: 1.5, cpcMm2: 1.5, failed: ["capacity"] });
  const none = chooseCircuit(supply, draft(2300), { ...offer, devices: [devices[1]] }, rules);
  assert.equal(none.status, "no size");
  assert.equal(none.trials.length, areas.length);
  assert.ok(none.trials.every(trial => trial.failed.includes("breaking")));
});

test("devices of one rating share the search for the smallest size", () => {
  // At 45 m the loop is too long for D16 below 6 mm². B16 holds from 4 mm².
  const s = { ...supply, ze: 0.35 };
  const input = { ...draft(1, { method: "C", lengthM: 45 }), loads: [{ phase: "L1", amps: 15, pf: 1 }] };
  const curve = name => ({ ...device(16), curve: name });
  const at = (...names) => chooseCircuit(s, input, { ...offer, devices: names.map(curve) }, { ...rules, maxDropPercent: 5 });
  const alone = ["B", "D"].map(name => at(name).circuit.cable.mm2);
  assert.ok(alone[0] < alone[1], alone.join());
  for (const names of [["B", "D"], ["D", "B"]]) {
    const { circuit, smaller } = at(...names);
    assert.deepEqual([circuit.device.curve, circuit.cable.mm2], ["B", alone[0]]);
    assert.deepEqual(smaller, at("B").smaller);
  }
  for (const names of [["B", "C"], ["C", "B"]]) {
    const near = chooseCircuit(supply, draft(2300), { ...offer, devices: names.map(curve) }, rules);
    assert.equal(near.circuit.device.curve, names[0]);
  }
});

test("one line area can be offered with two protective conductors", () => {
  const pair = (mm2, cpcMm2) => ({ mm2, cpcMm2, drop: { xOhmKm: 0.08 } });
  const at = (letThroughA2s, sizes) => chooseCircuit(supply, draft(2300),
    { devices: [{ ...device(16), letThroughA2s }], sizes }, rules);
  const sizes = [pair(2.5, 2.5), pair(4, 1.5), pair(2.5, 1.5)];
  // 1.5 mm² Cu PVC withstands 29,756 A²s and 2.5 mm² withstands 82,656 A²s.
  const chosen = energy => [at(energy, sizes).circuit.cable.mm2, at(energy, sizes).circuit.cable.cpcMm2];
  assert.deepEqual(chosen(29000), [2.5, 1.5]);
  assert.deepEqual(chosen(30000), [2.5, 2.5]);
  assert.deepEqual(at(30000, sizes).smaller, { inA: 16, curve: "B", mm2: 2.5, cpcMm2: 1.5, failed: ["thermal"] });
  assert.deepEqual(at(90000, sizes).trials.map(({ mm2, cpcMm2 }) => [mm2, cpcMm2]), [[2.5, 1.5], [2.5, 2.5], [4, 1.5]]);
  assert.throws(() => at(30000, [pair(4, 1.5), pair(4, 1.5)]), RangeError);
  assert.deepEqual(at(29000, [...sizes, pair(3, 1.5), pair(3, 2.5)]).unrated, [3]);
});

test("a load above every device is not sized", () => {
  const choice = chooseCircuit(supply, draft(20000), offer, rules);
  assert.deepEqual(choice, { status: "above devices", ib: 20000 / (230 * 0.9), largestA: 63 });
});

test("unrated sizes are listed and never shown as failures", () => {
  const sizes = [size(95), size(3), ...offer.sizes];
  const choice = chooseCircuit(supply, draft(2300), { ...offer, sizes }, rules);
  assert.deepEqual(choice.unrated, [3, 95]);
  assert.equal(choice.smaller, null);
  assert.equal(choice.circuit.cable.mm2, 1.5);
});

test("the withstand of Schneider Electrical Installation Guide G53 selects 4 mm² Cu XLPE", () => {
  const at = letThroughA2s => chooseCircuit(supply, draft(1000, { insulation: "XLPE", operatingC: 90 }),
    { devices: [{ ...device(16), letThroughA2s }], sizes: [6, 2.5, 4].map(mm2 => size(mm2)) }, rules);
  assert.equal(at(327184).circuit.cable.mm2, 4);
  assert.deepEqual(at(327184).smaller, { inA: 16, curve: "B", mm2: 2.5, cpcMm2: 2.5,
    failed: ["thermal"] });
  assert.equal(at(327185).circuit.cable.mm2, 6);
});

test("Schneider Electrical Installation Guide G69 circuit C7 is refused without method F and 95 mm²", () => {
  // Published 140 kW at 0.85, 238 A and 95 mm² by method F.
  const loads = [{ phase: "ABC", watts: 140000, pf: 0.85 }];
  const input = { ...draft(1, { lengthM: 5, method: "F" }), loads };
  const devices = [device(250)];
  const sizes = [70, 95].map(mm2 => size(mm2));
  assert.throws(() => chooseCircuit(supply, input, { devices, sizes }, rules), /Unsupported IEC rating.*method=F/);
  const tray = { ...input, cable: { ...input.cable, method: "E" } };
  const choice = chooseCircuit(supply, tray, { devices, sizes }, rules);
  assert.equal(choice.status, "no size");
  assert.equal(choice.ib.toFixed(0), "238");
  assert.deepEqual(choice.unrated, [95]);
});

test("invalid drafts and offers are refused before the search", () => {
  const at = (changes, input = draft(2300)) => () =>
    chooseCircuit(supply, input, { ...offer, ...changes }, rules);
  for (const changes of [
    { sizes: [] }, { devices: [] }, { sizes: [size(4), size(4)] }, { devices: [device(16), device(16)] },
    { sizes: [...offer.sizes, size(400)] }, { sizes: [size(1.5), size(2.5, NaN)] },
    { devices: [device(16), { ...device(63), breakingA: 0 }] },
  ]) assert.throws(at(changes), RangeError, JSON.stringify(changes));
  assert.throws(at({}, draft(0)), RangeError);
  for (const loads of [null, undefined, {}, [], [null], [undefined], "ab"]) {
    assert.throws(at({}, { ...draft(1), loads }), RangeError);
  }
  assert.throws(() => chooseCircuit(null, draft(1), offer, rules), RangeError);
  assert.throws(at({}, draft(1, { lengthM: undefined })), /lengthM/);
  const provider = { source: "broken", factors: () => { throw new TypeError("provider"); } };
  assert.throws(() => chooseCircuit(supply, draft(1), offer, { ...rules, ratings: provider }), TypeError);
});
