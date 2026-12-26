// Largest conductor resistance by size and material, against the tables of cable makers.
import test from "node:test";
import assert from "node:assert/strict";
import { checkCircuit, chooseCircuit, iec } from "../dist/index.js";

// Ω/km at 20 °C, copied from each maker's own table. Links in README.
const lappCu = { 0.5: 36.0, 0.75: 24.5, 1: 18.1, 1.5: 12.1, 2.5: 7.41, 4: 4.61, 6: 3.08, 10: 1.83, 16: 1.15, 25: 0.727,
  35: 0.524, 50: 0.387, 70: 0.268, 95: 0.193, 120: 0.153, 150: 0.124, 185: 0.0991, 240: 0.0754, 300: 0.0601 };
const baykaCu = { 0.5: 36.0, 0.75: 24.5, 1: 18.1, 1.5: 12.1, 2.5: 7.41, 4: 4.61, 6: 3.08, 10: 1.83, 16: 1.15, 25: 0.727,
  35: 0.524, 50: 0.387, 70: 0.268, 95: 0.193, 120: 0.153, 150: 0.124, 185: 0.0991, 240: 0.0754, 300: 0.0601 };
const baykaAl = { 10: 3.08, 16: 1.91, 25: 1.20, 35: 0.868, 50: 0.641, 70: 0.443, 95: 0.320, 120: 0.253, 150: 0.206,
  185: 0.164, 240: 0.125, 300: 0.100 };
const faberAl = { 10: 3.08, 16: 1.91, 25: 1.2, 35: 0.868, 50: 0.641, 70: 0.443, 95: 0.32, 120: 0.253, 150: 0.206,
  185: 0.164, 240: 0.125, 300: 0.1 };
const hesAl = { 25: 1.20, 35: 0.868, 50: 0.641, 70: 0.443, 95: 0.320, 120: 0.253, 150: 0.206, 185: 0.164, 240: 0.125 };

const supply = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400, ze: 0.02, prospectiveA: 6000 };
const anyRating = { source: "test", factors: () => ({ it: 1000, ca: 1, cg: 1 }) };
function run(cable, loads = [{ phase: "L1", amps: 1, pf: 1 }], rules = {}) {
  return checkCircuit(supply, { id: "a", loads, device: { curve: "B", inA: 160, breakingA: 6000, letThroughA2s: 13225 },
    cable: { material: "Cu", insulation: "PVC", method: "C", mm2: 50, cpcMm2: 50, lengthM: 1000, grouping: 1, ambientC: 30,
      operatingC: 70, drop: { xOhmKm: 0.08 }, ...cable } },
  { ratings: anyRating, demand: { a: 1 }, maxDropPercent: 3, cmin: 0.95, ...rules });
}
const near = (actual, expected) => assert.ok(Math.abs(actual / expected - 1) < 1e-12, `${actual} ${expected}`);

test("the makers agree, and each size takes their value", () => {
  assert.deepEqual(lappCu, baykaCu);
  assert.deepEqual(baykaAl, faberAl);
  for (const [mm2, ohm] of Object.entries(hesAl)) assert.equal(baykaAl[mm2], ohm);
  for (const [material, table, warm] of [["Cu", lappCu, 1 + 0.00393 * 50], ["Al", baykaAl, 1 + 0.00403 * 50]]) {
    for (const [mm2, ohm] of Object.entries(table)) {
      const row = run({ material, mm2: Number(mm2), cpcMm2: Number(mm2) });
      near(row.r1, ohm * warm);
      assert.equal(row.r2, row.r1);
    }
  }
});

test("line and protective conductor each take the value of their own size", () => {
  const { r1, r2 } = run({ mm2: 70, cpcMm2: 35 });
  near(r1 / r2, 0.268 / 0.524);
});

test("16 mm² Al with 40 A over 38.5 m loses 3.073 %, above a limit of 3 %", () => {
  // 80 A × 38.5 m × 1.91 Ω/km × 1.2015 = 7.068 V. One resistivity for every size gave 2.958 %.
  const { drop } = run({ material: "Al", mm2: 16, lengthM: 38.5 }, [{ phase: "L1", amps: 40, pf: 1 }]);
  assert.equal(drop.vdPercent.toFixed(3), "3.073");
  assert.equal(drop.pass, false);
});

test("50 mm² Cu with 21.1 kW at pf 0.8 over 74.6 m is above a limit of 3 %", () => {
  // 229.35 A × (0.0345434 Ω × 0.8 + 0.005968 Ω × 0.6) = 7.159 V. One resistivity for every size gave 2.993 %.
  const { drop } = run({ mm2: 50, lengthM: 74.6 }, [{ phase: "L1", watts: 21100, pf: 0.8 }]);
  assert.equal(drop.vdPercent.toFixed(3), "3.113");
  assert.equal(drop.pass, false);
});

test("the choice takes 25 mm² Al where 16 mm² only passed by the lower resistance", () => {
  const rules = { ratings: iec, demand: { a: 1 }, maxDropPercent: 3, cmin: 0.95 };
  const cable = { material: "Al", insulation: "PVC", method: "C", lengthM: 38.5, grouping: 1, ambientC: 30, operatingC: 70 };
  const sizes = [10, 16, 25].map(mm2 => ({ mm2, cpcMm2: mm2, drop: { xOhmKm: 0.08 } }));
  const devices = [{ curve: "B", inA: 40, breakingA: 6000, letThroughA2s: 13225 }];
  const choice = chooseCircuit(supply, { id: "a", loads: [{ phase: "L1", amps: 40, pf: 1 }], cable }, { devices, sizes }, rules);
  assert.equal(choice.circuit.cable.mm2, 25);
  assert.deepEqual(choice.smaller.failed, ["drop"]);
});

test("a size the tables lack takes their greatest product of resistance and area, so it never reads low", () => {
  // Cu 50 mm²: 0.387 × 50 = 19.35. Al 50 mm²: 0.641 × 50 = 32.05 Ω·mm²/km. The makers list no Al below 10 mm².
  for (const [material, product, warm, sizes] of [["Cu", 19.35, 1.1965, [1.04, 3, 49.9, 299]],
    ["Al", 32.05, 1.2015, [2.5, 4, 6, 17]]]) {
    for (const mm2 of sizes) near(run({ material, mm2, cpcMm2: mm2 }).r1, product * warm / mm2);
  }
  for (const [table, product] of [[lappCu, 19.35], [baykaAl, 32.05]]) {
    assert.equal(Math.max(...Object.entries(table).map(([mm2, ohm]) => mm2 * ohm)), product);
  }
});
