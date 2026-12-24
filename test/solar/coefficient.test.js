// The substitute for a missing Vmpp coefficient against sheets that do print one.
import test from "node:test";
import assert from "node:assert/strict";
import { stringRange, vmpCoefficient } from "../../dist/solar/index.js";

// Printed values in %/°C: γ(Pmax), α(Isc), β(Vmp), and the substitute minus the printed β(Vmp).
// A negative difference is the safe side. Evergreen's link is the maker's own site.
// The Kyocera links are copies on other sites: a seller, a data sheet collection and a trade directory.
// Kyocera's own rows do not add up: β(Vmp) + α(Imp) is 0.01 to 0.06 more negative than γ(Pmax).
const sheets = [
  // https://www.evergreensolar.com/upload/es-a%20fa3%20datasheets/ES-A_fa3_200_205_210_EN_010409.pdf
  ["Evergreen ES-A fa3", -0.43, 0.05, -0.40, -0.08],
  // https://www.enf.com.cn/Product/pdf/Crystalline/5785e8adcc09b.pdf (copy)
  ["Kyocera KD260GX-LFB2", -0.45, 0.06, -0.48, -0.03],
  // https://www.khmersolar.com/documents/Kyocera%20145W%20specification%20sheet.pdf (reseller's copy)
  ["Kyocera KD145SX-UFU", -0.46, 0.06, -0.52, 0],
  // https://reenergyhub.com/files/hersteller/Kyocera/pdf/Kyocera_KD185GX-LPU_EN.pdf (copy)
  ["Kyocera KD185GX-LPU", -0.45, 0.06, -0.52, 0.01],
];

test("γ(Pmax) − α(Isc) against printed Vmpp coefficients", () => {
  for (const [name, gamma, alpha, printed, difference] of sheets) {
    const substitute = 100 * vmpCoefficient(gamma / 100, alpha / 100);
    assert.ok(Math.abs(substitute - printed - difference) < 1e-9, `${name}: ${substitute}`);
  }
});

test("the substitute on GoodWe's example gives 15 to 17 modules, not 14 to 18", () => {
  // GoodWe's inputs from pairs.test.js. GoodWe prints neither γ nor α. JA's sheet for a module with the same Voc, Vmp,
  // Isc and Imp prints -0.350 and +0.045 %/°C (reseller's copy, linked in pairs.test.js).
  // Hot: 41.96 × (1 − 0.00395 × 46.25) = 34.29 V, 14 × 34.29 = 480.1 V and 15 × 34.29 = 514.4 V against 510 V.
  // Cold: 41.96 × (1 + 0.00395 × 43.75) = 49.21 V, 17 × 49.21 = 836.6 V and 18 × 49.21 = 885.8 V against 860 V.
  const module = {
    vocV: 49.9, vmpV: 41.96, iscA: 14, impA: 13.11, betaVocPerC: -0.00265,
    betaVmpPerC: vmpCoefficient(-0.0035, 0.00045), maxSystemV: 1500, seriesFuseA: 25, currentFactor: 1,
  };
  const tracker = { minV: 510, maxV: 860, maxInputA: 30, maxShortCircuitA: 37.5 };
  const range = stringRange(module, { phases: 3, acMaxA: 80, dcMaxV: 1100, trackers: [tracker] }, 0,
    { minC: -18.75, maxC: 71.25 });
  assert.equal(range.vmpHotV.toFixed(2), "34.29");
  assert.equal(range.vmpColdV.toFixed(2), "49.21");
  assert.deepEqual([range.min, range.max], [15, 17]);
});

test("refused coefficients", () => {
  assert.equal(vmpCoefficient(-0.003, 0), -0.003);
  assert.throws(() => vmpCoefficient(-0.35, 0.00045), /gammaPmaxPerC/);
  assert.throws(() => vmpCoefficient(0.0035, 0.00045), /gammaPmaxPerC/);
  assert.throws(() => vmpCoefficient(undefined, 0.00045), /gammaPmaxPerC/);
  assert.throws(() => vmpCoefficient(-0.0035, 0.045), /alphaIscPerC/);
  assert.throws(() => vmpCoefficient(-0.0035, -0.0001), /alphaIscPerC/);
  assert.throws(() => vmpCoefficient(-0.0035), /alphaIscPerC/);
});
