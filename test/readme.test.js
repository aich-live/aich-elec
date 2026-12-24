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
    id: "lights", loads: [{ phase: "L1", amps: 20 }],
    device: { curve: "B", inA: 20, breakingA: 6000, letThroughA2s: 13225 },
    cable: {
      material: "Cu", insulation: "PVC", method: "C", mm2: 2.5, cpcMm2: 1.5,
      lengthM: 20, grouping: 1, ambientC: 30, operatingC: 70, drop: { mvPerAmpM },
    },
  }, rules);
  assert.equal(row.drop.volts, 7.6);
});

test("the installation link and NOTICE carry the version of the package", () => {
  const read = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const { version } = JSON.parse(read("package.json"));
  assert.ok(read("README.md").includes(`/releases/download/v${version}/aich-elec-${version}.tgz`));
  assert.ok(read("NOTICE").startsWith(`aich-elec ${version}\n`));
});

test("README gives the rounded lighting total for K = 19", () => {
  const text = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(text, /K = 19.*10\.1 V.*4\.4%/);
});

test("G32 rounded feeder and tabulated lighting drops at 230 V", () => {
  const supply = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
  const rules = { ratings: iec, demand: { line: 1 }, maxDropPercent: 5, cmin: 0.95 };
  function volts(phase, amps, mm2, lengthM, mvPerAmpM) {
    return checkCircuit(supply, {
      id: "line", loads: [{ phase, amps }],
      device: { curve: "B", inA: 20, breakingA: 6000, letThroughA2s: 13225 },
      cable: {
        material: "Cu", insulation: "PVC", method: "C", mm2, cpcMm2: mm2,
        lengthM, grouping: 1, ambientC: 30, operatingC: 70, drop: { mvPerAmpM },
      },
    }, rules).drop.volts;
  }
  const feeder = Number(volts("ABC", 150, 70, 50, 0.59).toFixed(1));
  assert.equal(feeder, 4.4);
  const neutral = Number((feeder / Math.sqrt(3)).toFixed(2));
  assert.equal(neutral, 2.54);
  const lighting = volts("L1", 20, 2.5, 20, 19);
  assert.equal(lighting, 7.6);
  const rounded = (lighting + neutral).toFixed(1);
  assert.equal(rounded, "10.1");
  assert.equal((Number(rounded) * 100 / supply.u0).toFixed(1), "4.4");
});
