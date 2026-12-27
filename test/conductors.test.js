// Data-sheet resistances at 20 °C through each public circuit entry point.
// Values below are synthetic so that mistakes in the choice of conductor are visible.
import assert from "node:assert/strict";
import test from "node:test";
import { assessCircuit, assessFeeder, checkBoard, checkCircuit, chooseCircuit, circuitLimits,
  iec } from "../dist/index.js";

const s = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 5000 };
const rules = { ratings: iec, demand: { a: 1 }, maxDropPercent: 3, cmin: 0.95 };
const device = { curve: "B", inA: 10, breakingA: 6000, letThroughA2s: 13225 };
const draft = { id: "a", loads: [{ phase: "L1", amps: 10, pf: 1 }],
  cable: { material: "Cu", insulation: "PVC", method: "C", lengthM: 20,
    grouping: 1, ambientC: 30, operatingC: 70 } };
const size = { mm2: 2.5, cpcMm2: 1.5, drop: { xOhmKm: 0.08 } };
const stated = { ...size, ohmKm20: 9, cpcOhmKm20: 14 };
const input = chosen => ({ ...draft, device, cable: { ...draft.cable, ...chosen } });
const read = chosen => checkCircuit(s, input(chosen), rules);
const limits = chosen => circuitLimits(s, draft, chosen, device, rules);
const select = sizes => chooseCircuit(s, draft, { devices: [device], sizes }, rules);
const feeder = chosen => assessFeeder({ supply: s, lostPercent: 0 },
  { id: "a", device, cable: input(chosen).cable, phases: 1, amps: { L1: 10 }, pf: 1 }, rules);

test("line and protective resistance are independent and follow the existing thermal correction", () => {
  const row = read(stated);
  const factor = 1 + 0.00393 * 50;
  assert.equal(row.r1, 9 * factor * 20 / 1000);
  assert.equal(row.r2, 14 * factor * 20 / 1000);
  assert.equal(read({ ...size, ohmKm20: 9 }).r2, read(size).r2);
  assert.equal(read({ ...size, cpcOhmKm20: 14 }).r1, read(size).r1);
  assert.ok(row.zs > read(size).zs);
  assert.ok(row.vdPercent > read(size).vdPercent);
  assert.deepEqual(checkBoard(s, [input(stated)], rules).rows, [row]);
  const assessment = assessCircuit(s, input(stated), rules);
  assert.deepEqual(assessment.fault, row.fault);
  assert.deepEqual(assessment.drop, row.drop);
  const coefficient = { ...size, drop: { mvPerAmpM: 12 } };
  assert.equal(read({ ...stated, drop: coefficient.drop }).vdPercent, read(coefficient).vdPercent);
});

test("table values reproduce all computed circuit fields and limits exactly", () => {
  const table = { ...size, ohmKm20: 7.41, cpcOhmKm20: 12.1 };
  assert.deepEqual({ ...read(table), cable: input(size).cable }, read(size));
  assert.deepEqual(limits(table), limits(size));
  assert.ok(limits(stated).lengthM < limits(size).lengthM);
  assert.ok(limits(stated).ze.ohm < limits(size).ze.ohm);
});

test("each offered size carries its own resistance and a shared draft cannot override it", () => {
  const larger = { ...stated, mm2: 4, ohmKm20: 5 };
  const choice = select([{ ...size, ohmKm20: 20 }, larger]);
  assert.equal(choice.status, "chosen");
  assert.equal(choice.circuit.cable.mm2, 4);
  assert.deepEqual(choice.row, read(larger));
  assert.deepEqual(choice.smaller.failed, ["drop"]);
  for (const key of ["ohmKm20", "cpcOhmKm20"]) {
    const common = { ...draft, cable: { ...draft.cable, [key]: 1 } };
    assert.throws(() => chooseCircuit(s, common, { devices: [device], sizes: [size] }, rules), RangeError);
    assert.throws(() => circuitLimits(s, common, size, device, rules), RangeError);
  }
});

test("feeder loss, loop and open points track the stated conductors", () => {
  const includes = (c, code) => feeder(c).open.some(p => p.code === code);
  const row = feeder(stated);
  assert.ok(row.to.supply.ze > feeder(size).to.supply.ze);
  assert.ok(row.to.lostPercent.L1 > feeder(size).to.lostPercent.L1);
  assert.equal(includes(size, "flexible-conductor"), true);
  assert.equal(includes({ ...size, ohmKm20: 9 }, "flexible-conductor"), true);
  assert.equal(includes({ ...size, cpcOhmKm20: 14 }, "flexible-conductor"), true);
  assert.equal(includes(stated, "flexible-conductor"), false);
  assert.equal(includes({ ...stated, drop: { xOhmKm: 0 } }, "zero-reactance"), true);
});

test("invalid resistance is rejected even on partial declarations and unused sizes", () => {
  for (const key of ["ohmKm20", "cpcOhmKm20"]) {
    for (const value of [0, -1, Infinity, NaN, "1", null]) {
      const invalid = { ...stated, [key]: value };
      assert.throws(() => read(invalid), RangeError);
      assert.throws(() => assessCircuit({}, { cable: invalid }, {}), RangeError);
      assert.throws(() => feeder(invalid), RangeError);
      assert.throws(() => limits(invalid), RangeError);
      assert.throws(() => select([size, { ...invalid, mm2: 6 }]), RangeError);
    }
  }
});

test("a protective conductor can govern selection without changing the voltage drop", () => {
  const supply = { ...s, ze: 3.8 };
  const weak = { ...stated, cpcOhmKm20: 30 };
  const strong = { ...stated, cpcMm2: 2.5, cpcOhmKm20: 9 };
  const first = checkCircuit(supply, input(weak), rules);
  const second = checkCircuit(supply, input(strong), rules);
  assert.equal(first.vdPercent, second.vdPercent);
  assert.equal(first.fault.pass, false);
  assert.equal(second.pass, true);
  for (const sizes of [[weak, strong], [strong, weak]]) {
    const choice = chooseCircuit(supply, draft, { devices: [device], sizes }, rules);
    assert.equal(choice.status, "chosen");
    assert.deepEqual(choice.row, second);
    assert.deepEqual(choice.smaller.failed, ["fault"]);
  }
});
