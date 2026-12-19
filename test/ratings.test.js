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
  test(`IEC refuses buried method ${method} without declared soil resistivity`, () => {
    const wire = { ...cable, method, mm2: 10 };
    assert.throws(() => iec.factors(wire, false), {
      name: "RangeError",
      message: `Unsupported IEC rating: method=${method}, material=Cu, mm2=10, insulation=PVC, `
        + "ambientC=20, grouping=1, loaded=2, soilResistivity=undefined",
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

const duct = { ...circuit.cable, method: "D1", soilResistivity: 2.5, mm2: 10 };

test("G20 distinguishes ducted and directly buried PVC for both metals", () => {
  for (const [material, d1, d2] of [["Cu", 64, 70], ["Al", 50, 53]]) {
    const wire = { ...duct, material, mm2: 16 };
    assert.equal(iec.factors(wire, true).it, d1);
    assert.equal(iec.factors({ ...wire, method: "D2" }, true).it, d2);
  }
});

test("4D4A, G13, G14 and ABB Table 12 combine once for two touching ducts", () => {
  const cable = { ...duct, ambientC: 30, soilResistivity: 2, grouping: 2, ci: 0.8 };
  const row = checkCircuit(supply, { ...circuit, cable }, rules);
  assert.deepEqual(iec.factors(cable, false), { it: 60, ca: 0.89, cs: 1.05, cg: 0.85 });
  assert.ok(Math.abs(row.iz - 38.1276) < 1e-9);
});

test("G14 and G18 use the direct burial column for three touching cables", () => {
  const cable = { ...duct, method: "D2", grouping: 3, soilResistivity: 3 };
  assert.deepEqual(iec.factors(cable, true), { it: 54, ca: 1, cs: 0.90, cg: 0.65 });
});

function buriedRow(amps, overrides = {}) {
  const cable = { ...duct, method: "D2", grouping: 3, soilResistivity: 3, ...overrides };
  return checkCircuit({ ...supply, phases: 3 }, {
    ...circuit, cable, loads: [{ phase: "ABC", amps, pf: 1 }],
    device: { ...circuit.device, inA: amps },
  }, rules);
}

test("three touching D2 circuits near 31.59 A warn without failing", () => {
  const row = buriedRow(31);
  assert.ok(Math.abs(row.iz - 31.59) < 1e-9);
  assert.equal(row.pass, true);
  assert.equal(row.warnings.length, 1);
  assert.match(row.warnings[0], /project-specific thermal calculation/);
  assert.match(row.capacity.source, /B\.52\.18 and B\.52\.19.*0\.7 m.*2\.5 K·m\/W/);
});

test("reference soil and single circuits stay quiet even near their own ratings", () => {
  assert.deepEqual(buriedRow(34, { soilResistivity: 2.5 }).warnings, []);
  assert.deepEqual(buriedRow(48, { grouping: 1 }).warnings, []);
});

test("the warning covers both sides of the corrected rating within 10%", () => {
  const cable = { method: "D1", soilResistivity: 2 };
  const { iz } = buriedRow(30, cable);
  for (const ratio of [0.9, 1.1]) {
    assert.equal(buriedRow(iz * ratio, cable).warnings.length, 1);
  }
  for (const ratio of [0.899, 1.101]) {
    assert.deepEqual(buriedRow(iz * ratio, cable).warnings, []);
  }
});

test("buried ratings refuse unsupported conditions and unverified columns", () => {
  for (const fields of [
    { soilResistivity: 0.4 }, { soilResistivity: 3.1 }, { soilResistivity: 1.2 },
    { ambientC: 5 }, { ambientC: 65 }, { ambientC: 22 }, { grouping: 7 },
    { insulation: "XLPE" }, { method: "D2", material: "Al" },
  ]) assert.throws(() => iec.factors({ ...duct, ...fields }, true), RangeError);
  assert.throws(() => iec.factors({ ...duct, method: "D2" }, false), RangeError);
});

test("method D selects 6 mm² for 40 A between the 37 and 46 A ratings", () => {
  // IET Wiring Matters 87 (September 2021), PDF p. 19, Fig. 6, column 6. Synthetic load.
  const selected = [1.5, 2.5, 4, 6, 10].find(mm2 => checkCircuit(supply, {
    ...circuit, cable: { ...duct, method: "D", mm2 },
    loads: [{ phase: "L1", amps: 40, pf: 1 }], device: { ...circuit.device, inA: 40 },
  }, rules).capacity.pass);
  assert.equal(selected, 6);
});

test("D2 at reference conditions meets ABB's worked 157.4 A tabulated requirement at 70 mm²", () => {
  // ABB Electrical Installation Handbook vol. 2, §2.2, pp. 50–51 (PDF p. 27).
  // Transfer only the corrected current from the tray example. D2 ratings come from G20.
  const selected = [35, 50, 70].find(mm2 => checkCircuit({ ...supply, phases: 3 }, {
    ...circuit, cable: { ...duct, method: "D2", mm2 },
    loads: [{ phase: "ABC", amps: 157.4, pf: 1 }], device: { ...circuit.device, inA: 157.4 },
  }, rules).capacity.pass);
  assert.equal(selected, 70);
});
