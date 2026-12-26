// Published examples exercise individual quantities, not complete installation designs.
// Other inputs are synthetic fixtures in the units documented in README.
import test from "node:test";
import assert from "node:assert/strict";
import { checkBoard, checkCircuit, iec, eit } from "../dist/index.js";

const supply = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const cable = {
  material: "Cu", insulation: "PVC", method: "C", mm2: 2.5, cpcMm2: 1.5, lengthM: 20,
  grouping: 1, ambientC: 30, operatingC: 70, drop: { xOhmKm: 0 },
};
const device = { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 };
const rules = { ratings: iec, demand: { a: 1, b: 0.5 }, maxDropPercent: 5, cmin: 0.95 };
const circuit = {
  id: "a", cable, device, loads: [{ phase: "L1", watts: 2300, pf: 1 }],
};
function run(changes = {}, wire = {}, source = {}, options = {}) {
  return checkCircuit({ ...supply, ...source }, { ...circuit, cable: { ...cable, ...wire }, ...changes },
    { ...rules, ...options });
}
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, String(actual));
}

test("Schneider Electrical Installation Guide G31 example 1, running motor cable", () => {
  const row = run({ loads: [{ phase: "ABC", amps: 100, pf: 0.8 }] },
    { mm2: 35, lengthM: 50, drop: { mvPerAmpM: 1 } });
  // Published 15 V at terminals includes 10 V upstream.
  assert.equal(row.drop.volts, 5);
  assert.equal(row.vdPercent, 1.25);
  const total = 10 + row.drop.volts;
  assert.equal(total, 15);
  assert.equal(total * 100 / supply.lineVoltage, 3.75);
});

test("Schneider Electrical Installation Guide G32 example 2, feeder to lighting", () => {
  const row = run({ loads: [{ phase: "ABC", amps: 150 }] },
    { mm2: 70, lengthM: 50, drop: { mvPerAmpM: 0.59 } });
  // 7,500 ampere-metres, published feeder drop rounded to 4.4 V.
  assert.equal(row.drop.volts, 4.425);
  assert.equal(row.drop.volts.toFixed(1), "4.4");
});

test("Schneider Electrical Installation Guide F11, TT electrode and 300 mA RCD", () => {
  const source = { system: "TT", ra: 20 };
  const row = run({ rcd: { deltaA: 0.3, type: "A" } }, {}, source);
  assert.equal(row.fault.maxDeltaA, 2.5);
  assert.equal(row.fault.volts, 6);
  assert.ok(row.pass);
  assert.equal(run({}, {}, source).pass, false);
  assert.equal(run({ rcd: { deltaA: 0.3, type: "A" } }, {}, { ...source, ra: 170 }).pass, false);
});

test("Schneider Electrical Installation Guide G53 example, 4 mm² Cu XLPE and iC60N", () => {
  const wire = { insulation: "XLPE", mm2: 4, cpcMm2: 4 };
  const at = letThroughA2s => run({ device: { ...device, letThroughA2s } }, wire).thermal;
  assert.ok(at(100000).pass);
  // Published 0.3272 MA²s rounded, exact boundary at 572 A for one second.
  assert.equal(at(327184).minimumMm2, 4);
  assert.equal(at(327185).pass, false);
});

test("TN hot loop, resistive drop, equal breaking capacity and independent failures", () => {
  const row = run();
  assert.ok(row.pass);
  close(row.zs, 0.6668743);
  close(row.drop.volts, 3.546426);
  assert.equal(row.thermal.minimumMm2, 1);
  assert.equal(run({}, { cpcMm2: 0.75 }).thermal.cpc, false);
  assert.equal(run({}, { mm2: 1.5 }, { prospectiveA: 6001 }).breaking.pass, false);
  for (const [curve, ia] of [["B", 80], ["C", 160], ["D", 320]]) {
    const result = run({ device: { ...device, curve } }, {},
      { system: "TN-C-S", ze: 0.4 });
    assert.equal(result.fault.ia, ia);
    assert.equal(result.pass, curve !== "D");
  }
});

test("derating, EIT scope and overload", () => {
  const row = run({}, { grouping: 2, ambientC: 40, ci: 0.8 });
  close(row.iz, 15.0336);
  assert.equal(row.capacity.overload, false);
  assert.equal(row.pass, false);
  const wire = { ambientC: 40, method: "group2-single" };
  assert.equal(run({}, wire, {}, { ratings: eit }).iz, 21);
  assert.throws(() => run({}, { ...wire, grouping: 2 }, {}, { ratings: eit }), /Unverified/);
  assert.equal(run({}, { material: "Al", insulation: "XLPE" }).thermal.k, 94);
});

test("balanced loads, phase demand and diversity", () => {
  const b = { ...circuit, id: "b", loads: [{ phase: "ABC", watts: 5542.562584220407, pf: 0.8 }] };
  const board = checkBoard(supply, [circuit, b], { ...rules, incomerA: 16, maxSpreadA: 10 });
  close(board.phaseA.L1, 15);
  close(board.phaseA.L2, 5);
  close(board.phaseA.L3, 5);
  close(board.totalVA, 5764.101615137754);
  close(board.spreadA, 10);
  assert.ok(board.pass);
});

test("reject incomplete or contradictory declarations", () => {
  assert.throws(() => run({}, {}, {}, { demand: {} }));
  assert.throws(() => run({}, { ambientC: 31 }));
  assert.throws(() => run({}, { mm2: NaN }));
  assert.throws(() => run({ loads: [{ phase: "L1", amps: 2 }] }));
  assert.throws(() => run({ loads: [{ phase: "L2", amps: 1, pf: 1 }] }, {}, { phases: 1 }));
  assert.equal("seconds" in run().fault, false);
  assert.throws(() => run({}, {}, { system: "TT" }));
  assert.throws(() => checkBoard(supply, [circuit, circuit], rules));
});

test("longer runs increase drop and larger conductors preserve passes with fixed protection", () => {
  let passes = 0;
  let failures = 0;
  for (const lengthM of [1, 5, 15, 30, 60, 100, 200]) {
    for (const amps of [1, 8, 12, 16, 18]) {
      const loads = [{ phase: "L1", amps, pf: 0.8 }];
      let passed = false;
      for (const mm2 of [1.5, 2.5, 4, 6, 10, 16, 25]) {
        const wire = { lengthM, mm2, cpcMm2: mm2, drop: { xOhmKm: 0.08 } };
        const row = run({ loads }, wire);
        assert.ok(run({ loads }, { ...wire, lengthM: lengthM + 1 }).vdPercent > row.vdPercent);
        if (passed) assert.ok(row.pass);
        passed = row.pass;
        if (passed) passes++;
        else failures++;
      }
    }
  }
  assert.ok(passes && failures);
});

test("voltage limit, device overload and TT boundary give separate verdicts", () => {
  const limit = run({}, {}, {}, { maxDropPercent: 1.5 });
  assert.equal(limit.drop.pass, false);
  assert.equal(limit.pass, false);
  const overloaded = run({ loads: [{ phase: "L1", amps: 17, pf: 1 }] });
  assert.equal(overloaded.capacity.coordinated, false);
  assert.equal(overloaded.capacity.overload, true);
  assert.equal(overloaded.pass, false);
  const source = { system: "TT", ra: 100 };
  const row = run({ rcd: { type: "A", deltaA: 0.5 } }, {}, source);
  assert.equal(row.fault.volts, 50);
  assert.ok(row.pass);
});

test("three-phase reactive drop includes the quadrature component", () => {
  const loads = [{ phase: "ABC", amps: 10, pf: 0.8 }];
  const row = run({ loads }, { drop: { xOhmKm: 0.1 } });
  // 8 A active and 6 A reactive give about 1.4294 V per conductor.
  close(row.drop.volts, 2.4778206166041317);
});

test("material determines resistance even with obsolete declarations", () => {
  for (const [material, rho20] of [["Cu", 1.72e-8], ["Al", 0.01851]]) {
    const row = run({}, { material, lengthM: 300, rho20, alpha: 0.00393 });
    assert.equal(row.drop.pass, false);
    // 300 m of 2.5 mm²: 7.41 Ω/km for Cu, and 32.05 / 2.5 for Al, which has no table value at this size.
    close(row.r1, 0.3 * (material === "Cu" ? 7.41 * 1.1965 : 12.82 * 1.2015));
  }
});

test("both TN systems require positive Ze", () => {
  for (const system of ["TN-S", "TN-C-S"]) {
    for (const ze of [0, -1, undefined]) assert.throws(() => run({}, {}, { system, ze }), /ze/);
  }
});

test("TT omits Ze", () => {
  const { ze, ...source } = supply;
  assert.ok(checkCircuit({ ...source, system: "TT", ra: 20 },
    { ...circuit, rcd: { type: "A", deltaA: 0.03 } }, rules).pass);
});

test("7 kW oven on B16 fails at full current despite board diversity", () => {
  const oven = { ...circuit, id: "b", loads: [{ phase: "L1", watts: 7000, pf: 1 }] };
  const board = checkBoard(supply, [oven], rules);
  const row = board.rows[0];
  close(row.ib, 7000 / 230);
  close(row.drop.volts, 3.546426 * 7000 / 2300);
  assert.equal(row.capacity.pass, false);
  assert.equal(board.pass, false);
  close(board.totalVA, 3500);
});

test("fault loop and R/X drop share the insulation temperature floor", () => {
  for (const [insulation, limit] of [["PVC", 70], ["XLPE", 90]]) {
    const at = operatingC => run({}, { insulation, operatingC });
    close(at(30).zs, at(limit).zs);
    close(at(30).drop.volts, at(limit).drop.volts);
    assert.ok(at(limit + 5).drop.volts > at(limit).drop.volts);
    assert.ok(at(limit + 5).zs > at(limit).zs);
  }
});

test("board assessments are independent, inclusive and explicit when omitted", () => {
  const board = limits => checkBoard(supply, [circuit], { ...rules, ...limits });
  assert.equal(board().pass, null);
  assert.equal(board().incomer, "not assessed");
  assert.equal(board().imbalance, "not assessed");
  assert.equal(board({ incomerA: 9 }).pass, false);
  assert.equal(board({ maxSpreadA: 9 }).pass, false);
  assert.equal(board({ incomerA: 10 }).pass, null);
  assert.equal(board({ incomerA: 10, maxSpreadA: 10 }).pass, true);
  assert.throws(() => board({ incomerA: 0 }), /incomerA/);
  assert.throws(() => board({ maxSpreadA: -1 }), /maxSpreadA/);
});

for (const [field, changes, wire] of [
  ["id", { id: undefined }, {}], ["cable.drop", {}, { drop: undefined }], ["loads", { loads: [] }, {}],
]) {
  test("missing " + field, () => assert.throws(() => run(changes, wire), new RegExp(field)));
}

test("G21 Cu 2.5 columns and G16 enclosed groups", () => {
  for (const [method, ...expected] of [
    ["A1", 19.5, 18, 25, 23], ["A2", 18, 17.5, 23, 21], ["B1", 23, 21, 31, 27],
    ["B2", 21, 19.5, 27, 25], ["C", 27, 23, 33, 30], ["E", 30, 25, 36, 31],
  ]) {
    const values = ["PVC", "XLPE"].flatMap(insulation =>
      [false, true].map(abc => iec.factors({ ...cable, method, insulation }, abc).it));
    assert.deepEqual(values, expected);
  }
  assert.throws(() => run({}, { method: "A2", mm2: 35 }), /Unsupported/);
  assert.equal(run({}, { material: "Al", method: "B2" }).iz, 16.5);
});

test("G16 extended enclosed grouping", () => {
  for (const [grouping, cg] of [[12, 0.45], [16, 0.41], [20, 0.38]]) {
    assert.equal(run({}, { grouping }).capacity.cg, cg);
    assert.equal(run({}, { grouping, method: "B1" }).capacity.cg, cg);
  }
});

test("Thai Yazaki A24 group and core layouts", () => {
  for (const [method, two, three] of [
    ["group1-single", 17, 16], ["group1-multi", 16, 15],
    ["group2-single", 21, 18], ["group2-multi", 20, 17],
  ]) {
    const wire = { ...cable, method, ambientC: 40 };
    assert.equal(eit.factors(wire, false).it, two);
    assert.equal(eit.factors(wire, true).it, three);
  }
});

function hotDrop(mm2, phase, amps, lengthM, pf) {
  return run({ loads: [{ phase, amps, pf }] },
    { mm2, lengthM, insulation: "XLPE", operatingC: 90, drop: { xOhmKm: 0.08 } }).drop.volts;
}

test("R/X estimates compared with G30 coefficients at 90 C within 2% of rounded table", () => {
  for (const [size, phase, pf, expected] of [[2.5, "L1", 1, 19], [35, "ABC", 0.8, 1], [70, "ABC", 1, 0.59]]) {
    assert.ok(Math.abs(hotDrop(size, phase, 1, 1000, pf) / expected - 1) < 0.02);
  }
});

test("R/X motor estimate compared with the G31 running total", () => {
  const volts = hotDrop(35, "ABC", 100, 50, 0.8);
  close(volts, 5.044787809812865);
  assert.ok(Math.abs(10 + volts - 15) < 0.1);
});

test("R/X estimate for the G32 geometry with a line-neutral feeder contribution", () => {
  const feeder = hotDrop(70, "ABC", 150, 50, 1);
  const branch = hotDrop(2.5, "L1", 20, 20, 1);
  close(feeder, 4.439161349309463);
  close(branch, 7.5587928);
  assert.ok(Math.abs(branch + feeder / Math.sqrt(3) - 10.1) < 0.05);
});

test("diversity preserves circuit checks across devices and smaller CPCs", () => {
  for (const curve of ["B", "C", "D"]) {
    for (const inA of [6, 10, 16, 32]) {
      for (const cpcMm2 of [0.75, 1, 1.5]) {
        const item = { ...circuit, device: { ...device, curve, inA }, cable: { ...cable, cpcMm2 } };
        const full = checkCircuit(supply, item, rules);
        for (const a of [0.1, 0.5, 1]) {
          const board = checkBoard(supply, [item], { ...rules, demand: { a } });
          close(board.totalVA, 2300 * a);
          close(board.phaseA.L1, 10 * a);
          for (const key of ["ib", "capacity", "thermal", "fault", "drop", "pass"]) {
            assert.deepEqual(board.rows[0][key], full[key]);
          }
        }
      }
    }
  }
});

test("A1 PVC three loaded conductors rate below two (IEC B.52.4 vs B.52.2)", () => {
  for (const [mm2, two, three] of [[4, 26, 24], [6, 34, 31]]) {
    const rating = abc => iec.factors({ ...cable, method: "A1", insulation: "PVC", mm2 }, abc).it;
    assert.deepEqual([rating(false), rating(true)], [two, three]);
  }
});
