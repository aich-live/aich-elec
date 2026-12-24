// The inverter's circuit on the board, on both sides of every limit.
// The board case is the published IET example. The rest is computed by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { checkCircuit, iec } from "../../dist/index.js";
import { checkConnection } from "../../dist/solar/index.js";

const supply = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: {}, maxDropPercent: 5, cmin: 0.95 };
const cable = {
  material: "Cu", insulation: "PVC", method: "C", mm2: 4, cpcMm2: 4, lengthM: 12,
  grouping: 1, ambientC: 30, operatingC: 70, drop: { xOhmKm: 0 },
};
const device = { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 };
const inverter = { phases: 1, acMaxA: 16, dcMaxV: 600, trackers: [], separated: false, typeBNotRequired: true };
const source = { id: "pv", cable, device, inverter, phase: "L1", maxRisePercent: 1 };
const board = { ratedA: 125, incomerA: 100, otherSourcesA: 0 };
const connect = (c = {}, b = {}, s = {}) =>
  checkConnection({ ...supply, ...s }, { ...source, ...c }, { ...board, ...b }, rules);

test("IET Wiring Matters 103: 16 A behind 100 A needs 116 A", () => {
  const at = ratedA => connect({}, { ratedA }).board;
  assert.deepEqual([at(100).value, at(100).pass], [116, false]);
  assert.equal(connect({}, { ratedA: 100 }).pass, false);
  assert.equal(at(125).pass, true);
  assert.equal(connect().pass, true);
  // The boundary itself: InA of 116 A is enough, 115 A is not.
  assert.deepEqual([at(116).pass, at(115).pass], [true, false]);
});

test("other sources count on the board and through the incomer", () => {
  // 100 + 16 + 9 = 125 A.
  assert.deepEqual([connect({}, { otherSourcesA: 9 }).board.pass, connect({}, { otherSourcesA: 10 }).board.pass], [true, false]);
  // With no load, 16 + 84 = 100 A leaves through the incomer.
  const incomer = otherSourcesA => connect({}, { otherSourcesA, ratedA: 250 }).incomer;
  assert.deepEqual([incomer(84).pass, incomer(85).pass], [true, false]);
});

test("voltage rise equals the drop of a load with the same current", () => {
  const { rise, circuit } = connect();
  const load = checkCircuit(supply, { id: "load", cable, device, loads: [{ phase: "L1", amps: 16, pf: 1 }] },
    { ...rules, demand: { load: 1 } });
  assert.equal(rise.volts, load.drop.volts);
  // R at 70 °C = 0.01851 × (1 + 0.00393 × 50) / 4 = 0.00553680... Ω/m.
  // 2 × 16 A × 12 m × 0.0055368 = 2.12613 V, 0.92440% of 230 V.
  assert.ok(Math.abs(rise.volts - 2.12613) < 5e-6);
  assert.ok(Math.abs(rise.value - 0.9244) < 5e-5);
  assert.equal(rise.terminalV, 230 + rise.volts);
  assert.equal(circuit.design.ib, 16);
  // 1% is 2.3 V, reached at 2.3 / (32 × 0.0055368) = 12.981 m.
  const at = lengthM => connect({ cable: { ...cable, lengthM } });
  assert.deepEqual([at(12.98).rise.pass, at(12.99).rise.pass, at(12.99).pass], [true, false, false]);
});

test("the circuit check decides capacity: 16 A fits a 16 A device, 16.1 A does not", () => {
  assert.equal(connect().circuit.capacity.pass, true);
  const above = connect({ inverter: { ...inverter, acMaxA: 16.1 } });
  assert.deepEqual([above.circuit.capacity.pass, above.pass], [false, false]);
});

test("RCD type B unless separated or excused by the maker", () => {
  const type = (rcdType, changes) => connect({
    ...(rcdType && { rcd: { deltaA: 0.03, type: rcdType } }), inverter: { ...inverter, typeBNotRequired: false, ...changes },
  });
  assert.equal(type("B").rcd.pass, true);
  assert.equal(type("A").rcd.pass, false);
  assert.equal(type("A").pass, false);
  assert.equal(type("A", { separated: true }).rcd.pass, true);
  assert.equal(type("A", { typeBNotRequired: true }).rcd.pass, true);
  // No statement from the maker: unknown, unless the device is type B anyway.
  assert.equal(type("A", { typeBNotRequired: undefined }).rcd.pass, null);
  assert.equal(type("A", { typeBNotRequired: undefined }).pass, null);
  assert.equal(type("B", { typeBNotRequired: undefined }).rcd.pass, true);
  assert.deepEqual([type(undefined).rcd.pass, type(undefined).rcd.typeBRequired], [true, true]);
});

test("imbalance of a single-phase inverter on three phases", () => {
  const three = { phases: 3 };
  const at = (phaseA, maxImbalanceA) => connect({}, { phaseA, maxImbalanceA }, three).imbalance;
  // Loads 30, 20, 25: spread 10. Source on L1 alone: 16. Both: 14, 20, 25, spread 11. Largest 16.
  assert.equal(at({ L1: 30, L2: 20, L3: 25 }).value, 16);
  // Loads 10, 20, 25: spread 15. Both: -6, 20, 25, spread 31.
  const some = { L1: 10, L2: 20, L3: 25 };
  assert.equal(at(some).value, 31);
  assert.deepEqual([at(some, 31).pass, at(some, 30.9).pass, at(some).pass], [true, false, null]);
  // Without loads the source alone proves a failure, not a pass.
  assert.deepEqual([at(undefined, 15.9).pass, at(undefined, 16).pass], [false, null]);
  assert.equal(connect().imbalance.pass, true);
});

test("three-phase inverter: line voltage, equal phases", () => {
  const c = { phase: "ABC", inverter: { ...inverter, phases: 3 } };
  const row = connect(c, { maxImbalanceA: 0 }, { phases: 3 });
  // √3 × 16 × 12 × 0.0055368 = 1.84128 V of 400 V.
  assert.ok(Math.abs(row.rise.volts - 1.84128) < 5e-6);
  assert.equal(row.rise.terminalV, 400 + row.rise.volts);
  assert.deepEqual([row.imbalance.value, row.imbalance.pass, row.pass], [0, true, true]);
});

test("refused connections", () => {
  assert.throws(() => connect({ phase: "ABC" }, {}, { phases: 3 }), /phase/);
  assert.throws(() => connect({ inverter: { ...inverter, phases: 3 }, phase: "ABC" }), /Three-phase/);
  assert.throws(() => connect({ phase: "L2" }), /phases/);
  assert.throws(() => connect({}, { otherSourcesA: undefined }), /otherSourcesA/);
  assert.throws(() => connect({}, { incomerA: 0 }), /incomerA/);
  assert.throws(() => connect({ inverter: { ...inverter, acMaxA: 0 } }), /acMaxA/);
  assert.throws(() => connect({ maxRisePercent: undefined }), /maxDropPercent/);
});
