// A fixed sample of solar results. Run it to print the digest that test/solar/bits.test.js expects.
// Inputs are spread by arithmetic, so no random or platform function is involved.
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { iec } from "../dist/index.js";
import { checkArray, checkConnection, stringLayouts, stringRange } from "../dist/solar/index.js";

const cable = {
  material: "Cu", insulation: "PVC", method: "C", mm2: 6, cpcMm2: 6, lengthM: 12.3,
  grouping: 1, ambientC: 30, operatingC: 70, drop: { xOhmKm: 0.08 },
};
const device = { curve: "B", inA: 32, breakingA: 6000, letThroughA2s: 30000 };
const supply = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: {}, maxDropPercent: 5, cmin: 0.95 };

function one(i) {
  const module = {
    vocV: 37 + i * 0.137, vmpV: 31 + i * 0.113, iscA: 10 + i * 0.071, impA: 9.3 + i * 0.067,
    betaVocPerC: -0.0023 - i * 0.00001, maxSystemV: 1000, seriesFuseA: 25, currentFactor: 1 + (i % 4) * 0.05,
    ...(i % 5 ? { betaVmpPerC: -0.0029 - i * 0.00001 } : {}),
  };
  const tracker = { minV: 90 + i, maxV: 560, maxInputA: 20, maxShortCircuitA: 40 };
  const phases = i % 2 ? 3 : 1;
  const inverter = { phases, acMaxA: 11 + i * 0.31, dcMaxV: 600, trackers: [tracker, tracker], separated: false,
    ...(i % 3 ? {} : { shortCircuitFactor: 1.4 }) };
  const cell = { minC: -21.7 + i * 0.7, maxC: 61.3 + i * 0.3 };
  const wire = { ohmKm20: 5.09, lengthM: 7.7 + i, conductorC: 90, ratedA: 55 };
  const strings = [0, 0, 1].map((at, n) => ({
    id: `s${n}`, module, tracker: at, cable: wire, parts: [{ count: 5 + (i % 6), plane: n && i % 7 === 0 ? "b" : "a", shading: "open" }],
  }));
  const source = { id: "pv", cable, device, inverter, phase: phases === 3 ? "ABC" : "L2", maxRisePercent: 1 };
  const board = { ratedA: 100, incomerA: 63, otherSourcesA: i / 3, phaseA: { L1: i / 7, L2: 9.1, L3: 4.4 },
    ...(i % 4 === 1 ? { otherSourcesPhase: "L3" } : {}) };
  // The circuit row belongs to the root entry and has its own tests.
  const { circuit, ...connection } = checkConnection(supply, source, board, rules);
  return [
    stringRange(module, inverter, 0, cell), checkArray(inverter, strings, cell, { maxDropPercent: 3 }),
    stringLayouts(module, inverter, cell, { modules: 12 + (i % 9) }), connection, circuit.pass,
  ];
}

export const sample = () => Array.from({ length: 40 }, (_, i) => one(i));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = JSON.stringify(sample());
  console.log(process.platform, process.arch, process.version, text.length, createHash("sha256").update(text).digest("hex"));
}
