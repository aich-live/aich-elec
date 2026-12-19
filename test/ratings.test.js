// Rating refusals and TN magnetic checks.
// The source links and supported sizes are in README.
import test from "node:test";
import assert from "node:assert/strict";
import { checkCircuit, iec, eit } from "../dist/index.js";

const cable = {
  material: "Cu", insulation: "PVC", method: "C", mm2: 2.5, grouping: 1, ambientC: 20,
};

test("rating refusals identify the complete lookup", () => {
  for (const [table, overrides] of [
    [iec, { method: "D" }], [iec, { method: "C", ambientC: 25 }],
    [iec, { method: "C", ambientC: 30, grouping: 10 }],
    [eit, { method: "group2-single", ambientC: 40, material: "Al" }],
    [eit, { method: "group1-multi", ambientC: 35 }],
    [eit, { method: "group1-single", ambientC: 40, grouping: 2 }],
  ]) {
    const wire = { ...cable, ...overrides };
    assert.throws(() => table.factors(wire, false), error => {
      for (const [key, value] of Object.entries(wire)) {
        assert.ok(error.message.includes(`${key}=${value}`), error.message);
      }
      return error instanceof RangeError;
    });
  }
});

for (const method of ["D", "D1", "D2"]) {
  test(`IEC refuses buried method ${method} with the missing source`, () => {
    const wire = { ...cable, method, mm2: 10 };
    assert.throws(() => iec.factors(wire, false), {
      name: "RangeError",
      message: `Unsupported IEC rating: method=${method}, material=Cu, mm2=10, insulation=PVC, `
        + "ambientC=20, grouping=1, loaded=2; buried ratings need a current IEC 60364-5-52 D1/D2 source",
    });
  });
}

const supply = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: { a: 1 }, maxDropPercent: 5, cmin: 0.95 };
const circuit = {
  id: "a", loads: [{ phase: "L1", amps: 10, pf: 1 }],
  device: { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 },
  cable: { ...cable, cpcMm2: 1.5, lengthM: 20, operatingC: 70, drop: { xOhmKm: 0 } },
};

test("TN magnetic check needs no time selection", () => {
  const wire = { ...circuit.cable, method: "C", ambientC: 30 };
  const row = checkCircuit(supply, { ...circuit, cable: wire }, rules);
  assert.equal(row.fault.magneticSeconds, 0.1);
  assert.equal("seconds" in row.fault, false);
});
