// Voltage drop of feeders against the guide's example, checkCircuit and a nodal solution.
import test from "node:test";
import assert from "node:assert/strict";
import { assessCircuit, assessFeeder, checkCircuit, iec } from "../../dist/index.js";
import { nodalDrop } from "./nodal.mjs";
import { cable, chains, names, u0 } from "./population.mjs";

const supply = { system: "TN-S", phases: 3, u0, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const origin = { supply, lostPercent: 0 };
const rules = { ratings: iec, maxDropPercent: 5, cmin: 0.95 };
const device = { curve: "B", inA: 160, breakingA: 10000, letThroughA2s: 30000 };
const near = (actual, expected, tolerance, message) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message ?? ""} ${actual} against ${expected}`);
const three = value => ({ L1: value, L2: value, L3: value });
const run = (amps, pf, wire, from = origin) =>
  assessFeeder(from, { id: "f", phases: Object.keys(amps).length, amps, pf, cable: wire, device }, rules);

test("G31: 100 A through 50 m of 35 mm² behind a board that has lost 10 V gives 15 V", () => {
  // Schneider Electrical Installation Guide 2018, page G21: 1 V/A/km, 10 V lost before the board, 3.75 % of 400 V.
  const before = three(100 * 10 / Math.sqrt(3) / u0);
  const { drop } = run(three(100), 0.8, cable(35, 50, { mvPerAmpM: 1 }), { supply, lostPercent: before });
  near(drop.lines.L1.volts * Math.sqrt(3), 5, 0.1);
  near(drop.lostPercent * u0 / 100 * Math.sqrt(3), 15, 0.1);
});

/** G32, page G22: a 70 mm² feeder of 50 m with 150 A, then 20 m of 2.5 mm² with 20 A of lighting. */
function lighting(feederDrop, branchDrop) {
  const feeder = run(three(150), 1, cable(70, 50, feederDrop));
  const branch = assessCircuit(feeder.to.supply, { id: "b", loads: [{ phase: "L1", amps: 20, pf: 1 }],
    cable: cable(2.5, 20, branchDrop), device: { ...device, inA: 20 } }, rules);
  return feeder.drop.lines.L1.volts + branch.drop.volts;
}

test("G32: feeder and lighting branch give 10.1 V with the guide's coefficients", () => {
  near(lighting({ mvPerAmpM: 0.59 }, { mvPerAmpM: 19 }), 10.1, 0.1);
});

test("G32 by R/X at 70 °C gives 9.50 V, because the guide rounds and tabulates higher coefficients", () => {
  near(lighting({ xOhmKm: 0.08 }, { xOhmKm: 0.08 }), 9.498, 0.001);
  // The two coefficients that R/X replaces: 0.555 against 0.59 V/A/km and 17.7 against 19 V/A/km.
  near(Math.sqrt(3) * 0.268 * 1.1965, 0.555, 0.0005);
  near(2 * 7.41 * 1.1965, 17.7, 0.05);
});

test("one line alone gives the volts and percent of checkCircuit, bit for bit", () => {
  for (const line of names) {
    for (const [amps, pf, mm2, drop] of [[40, 0.83, 10, { xOhmKm: 0.08 }], [17.3, 1, 16, { xOhmKm: 0 }],
      [31.7, 0.91, 25, { mvPerAmpM: 1.7 }]]) {
      const wire = cable(mm2, 31.4, drop);
      const circuit = checkCircuit(supply, { id: "f", loads: [{ phase: line, amps, pf }], cable: wire, device },
        { ...rules, demand: { f: 1 } });
      const result = run({ [line]: amps }, pf, wire);
      assert.equal(result.drop.lines[line].volts, circuit.drop.volts);
      assert.equal(result.drop.lines[line].vdPercent, circuit.drop.vdPercent);
      assert.deepEqual([result.ib, result.neutralA], [circuit.ib, circuit.ib]);
    }
  }
});

test("equal lines give the volts of a balanced circuit, line to neutral", () => {
  for (const [amps, pf, drop] of [[40, 0.83, { xOhmKm: 0.08 }], [63, 1, { xOhmKm: 0 }], [31.7, 0.9, { mvPerAmpM: 1.7 }]]) {
    const wire = cable(16, 31.4, drop);
    const lineVoltage = Math.sqrt(3) * u0;
    const circuit = checkCircuit({ ...supply, lineVoltage }, { id: "f", loads: [{ phase: "ABC", amps, pf }], cable: wire,
      device }, { ...rules, demand: { f: 1 } });
    const { drop: row, ib, neutralA } = run(three(amps), pf, wire);
    for (const line of names) {
      near(row.lines[line].volts * Math.sqrt(3) / circuit.drop.volts, 1, 1e-12);
      near(row.lines[line].vdPercent / circuit.drop.vdPercent, 1, 1e-12);
    }
    assert.equal(ib, amps);
    near(neutralA, 0, 1e-12 * amps);
  }
});

test("the drop is judged on the sum from the origin, on the line that has lost most", () => {
  const wire = cable(16, 30);
  const first = run({ L1: 60, L2: 10, L3: 0 }, 1, wire);
  assert.equal(first.drop.worst, "L1");
  const second = run({ L1: 0, L2: 60, L3: 10 }, 1, wire, first.to);
  for (const line of names) {
    const sum = first.drop.lines[line].vdPercent + second.drop.lines[line].vdPercent;
    assert.equal(second.drop.lines[line].lostPercent, sum);
    assert.equal(second.to.lostPercent[line], sum);
  }
  const { drop } = second;
  assert.equal(drop.lostPercent, Math.max(...names.map(line => drop.lines[line].lostPercent)));
  assert.equal(drop.lines[drop.worst].lostPercent, drop.lostPercent);
  // Both cables lose 5 % on different lines. One number for both would add them.
  assert.ok(drop.lostPercent < 0.8 * (first.drop.lostPercent + Math.max(...names.map(line => drop.lines[line].vdPercent))));
  const limit = drop.lostPercent;
  const at = maxDropPercent => assessFeeder(first.to, { id: "f", amps: { L1: 0, L2: 60, L3: 10 }, pf: 1, cable: wire,
    device }, { ...rules, maxDropPercent }).drop.pass;
  assert.deepEqual([at(limit), at(limit * 0.999)], [true, false]);
});

test("a one-phase cable takes the loss of its own line, and the board behind it calls that line L1", () => {
  const from = { supply, lostPercent: { L1: 0.5, L2: 1.5, L3: -0.2 } };
  const { drop, to } = run({ L2: 20 }, 0.9, cable(10, 25), from);
  assert.deepEqual(Object.keys(drop.lines), ["L2"]);
  assert.equal(drop.lostPercent, 1.5 + drop.lines.L2.vdPercent);
  assert.deepEqual(to.lostPercent, { L1: drop.lostPercent });
  assert.equal(to.supply.phases, 1);
});

/** Every cable of every chain: what the library judges, and the nodal drop of the same board. */
function compare(count) {
  let [low, high, boards] = [0, 0, 0];
  for (const { feeders, loads, lines, ohms } of chains(count)) {
    const exact = nodalDrop(ohms, loads, u0);
    let from = origin;
    feeders.forEach((feeder, k) => {
      const { drop, to } = assessFeeder(from, feeder, rules);
      const difference = drop.lostPercent - Math.max(...lines[k].map(line => exact[k][line]));
      [low, high] = [Math.min(low, difference), Math.max(high, difference)];
      boards++;
      from = to;
    });
  }
  return { low, high, boards };
}

test("1,500 chains stay within -0.01 and +0.1 points of nominal voltage of a nodal solution", () => {
  // The power factor refers to the nominal voltage in both. The library takes the part of the drop in phase with the
  // voltage, as IEC 60364-5-52 Annex G does, which is never below the difference of the magnitudes.
  const { low, high, boards } = compare(1500);
  assert.ok(boards > 2500, `${boards} boards`);
  assert.ok(low >= -0.01, `lowest ${low}`);
  assert.ok(high <= 0.1, `highest ${high}`);
});
