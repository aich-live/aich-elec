// Check the published example against the G30 lighting coefficient.
// Exercise the same coefficient through the tabulated drop path.
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { checkCircuit, iec } from "../dist/index.js";

test("README G30 single-phase 2.5 mm² lighting example gives 7.6 V", () => {
  const text = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const mvPerAmpM = Number(text.match(/mvPerAmpM: (\d+)/)?.[1]);
  assert.equal(mvPerAmpM, 19);
  const supply = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
  const rules = { ratings: iec, demand: { lights: 1 }, maxDropPercent: 5, cmin: 0.95 };
  const row = checkCircuit(supply, {
    id: "lights", loads: [{ phase: "L1", amps: 20 }], disconnectS: 0.4,
    device: { curve: "B", inA: 20, breakingA: 6000, letThroughA2s: 13225 },
    cable: {
      material: "Cu", insulation: "PVC", method: "C", mm2: 2.5, cpcMm2: 1.5,
      lengthM: 20, grouping: 1, ambientC: 30, operatingC: 70, drop: { mvPerAmpM },
    },
  }, rules);
  assert.equal(row.drop.volts, 7.6);
});
