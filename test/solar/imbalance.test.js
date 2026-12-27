// Compare the public board check with partial generation and load at quarter steps.
// Subtract balanced contributions on all three phases instead of discarding them.
import assert from "node:assert/strict";
import test from "node:test";
import { iec } from "../../dist/index.js";
import { checkConnection } from "../../dist/solar/index.js";

const phases = ["L1", "L2", "L3"];
const fractions = [0, 0.25, 0.5, 0.75, 1];
const loads = [[0, 0, 0], [40, 5, 5], [10, 20, 25], [0, 30, 0], [7, 7, 7]];
const supply = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: {}, maxDropPercent: 5, cmin: 0.95 };
const cable = {
  material: "Cu", insulation: "PVC", method: "C", mm2: 10, cpcMm2: 10, lengthM: 8,
  grouping: 1, ambientC: 30, operatingC: 70, drop: { xOhmKm: 0 },
};
const device = { curve: "B", inA: 40, breakingA: 6000, letThroughA2s: 30000 };

function check(phase, otherSourcesPhase, otherSourcesA, load, maxImbalanceA) {
  const inverter = {
    phases: phase === "ABC" ? 3 : 1, acMaxA: 16, dcMaxV: 600, trackers: [], typeBNotRequired: true,
  };
  const circuit = { id: "pv", inverter, phase, cable, device, maxRisePercent: 1 };
  const phaseA = load && Object.fromEntries(phases.map((p, i) => [p, load[i]]));
  const board = { ratedA: 400, incomerA: 100, otherSourcesA, otherSourcesPhase, phaseA, maxImbalanceA };
  return checkConnection(supply, circuit, board, rules).imbalance;
}

function spread(load, phase, other, amps, fraction) {
  const draws = (p, source) => source === "ABC" || source === p;
  let peak = 0;
  for (const demand of fractions) {
    for (const generation of fractions) {
      const currents = phases.map((p, i) => load[i] * demand
        - (draws(p, phase) ? 16 * fraction : 0)
        - (draws(p, other) ? amps * generation : 0));
      peak = Math.max(peak, Math.max(...currents) - Math.min(...currents));
    }
  }
  return peak;
}

test("phase imbalance bounds partial output and reports each endpoint independently", () => {
  let cases = 0;
  for (const phase of [...phases, "ABC"]) {
    const sources = phase === "ABC" ? [...phases, "ABC"] : [phase, "ABC"];
    for (const other of sources) {
      for (const load of loads) {
        for (const amps of [0, 4, 16, 32]) {
          const balanced = phase === "ABC" && (other === "ABC" || amps === 0);
          const values = fractions.map(f => spread(load, phase, other, amps, f));
          const peak = balanced ? 0 : Math.max(...values);
          for (const limit of [undefined, 16, 20, 32]) {
            const row = check(phase, other, amps, load, limit);
            assert.equal(row.value, peak);
            assert.equal(row.withoutInverterA, balanced ? null : values[0]);
            assert.equal(row.withInverterA, balanced ? null : values.at(-1));
            assert.equal(row.pass, balanced ? true : limit === undefined ? null : peak <= limit);
            cases += 1;
          }
        }
      }
    }
  }
  assert.equal(cases, 800);
});

test("missing phase information distinguishes a proven overload from an unknown verdict", () => {
  for (const phase of phases) {
    for (const amps of [0, 4, 16, 32]) {
      const row = check(phase, undefined, amps, undefined, 20);
      assert.equal(row.value, 16 + amps);
      assert.equal(row.pass, 16 + amps > 20 ? false : null);
      assert.equal(row.withoutInverterA, null);
      assert.equal(row.withInverterA, null);
    }
  }
  const unknown = check("ABC", undefined, 16, loads[0], 20);
  assert.deepEqual([unknown.value, unknown.pass], [null, null]);
});
